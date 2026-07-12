import { normalizeCharacterCard, normalizePreset, normalizeRegexProfile, normalizeWorldBook, looksLikeAuxiliaryPreset, parseCharacterCardPng } from '@agent-tavern/st-compat';
import type { CharacterCard, Preset, RegexProfile, WorldBook } from '@agent-tavern/shared';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export type LegacySummary<T> = {
  items: T[];
  errors: Array<{ path: string; error: string }>;
};

export class LegacyAirpStore {
  constructor(private readonly root = process.env.AIRP_LEGACY_ROOT ?? 'D:/codebaby/Opencode--AIRP-SillyTavern') {}

  getRoot() {
    return this.root;
  }

  async listCharacters(): Promise<LegacySummary<Pick<CharacterCard, 'id' | 'spec' | 'data'> & { sourceFile: string }>> {
    const cardsDir = path.join(this.root, '角色卡');
    const entries = await safeReadDir(cardsDir);
    const items: Array<Pick<CharacterCard, 'id' | 'spec' | 'data'> & { sourceFile: string }> = [];
    const errors: Array<{ path: string; error: string }> = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const cardDir = path.join(cardsDir, entry.name);
      try {
        const { card, sourceFile } = await readCharacterCardFromDir(cardDir, entry.name);
        items.push({ id: card.id, spec: card.spec, data: card.data, sourceFile });
      } catch (error) {
        errors.push({ path: cardDir, error: errorMessage(error) });
      }
    }

    return { items, errors };
  }

  async getCharacter(id: string): Promise<CharacterCard | undefined> {
    try {
      const { card } = await readCharacterCardFromDir(path.join(this.root, '角色卡', id), id);
      return card;
    } catch {
      return undefined;
    }
  }

  async listPresets(limit = 200): Promise<LegacySummary<Preset>> {
    const roots = [path.join(this.root, 'presets'), path.join(this.root, '预设')];
    const items: Preset[] = [];
    const errors: Array<{ path: string; error: string }> = [];

    for (const root of roots) {
      for (const file of await walkJson(root, limit - items.length)) {
        if (items.length >= limit) break;
        if (looksLikeAuxiliaryPreset(file)) continue;
        try {
          const raw = await fs.readFile(file, 'utf8');
          const json = JSON.parse(raw);
          const id = stableId(file);
          const preset = normalizePreset(json, id, file);
          if (preset.entries.length > 0) {
            items.push(preset);
          }
        } catch (error) {
          errors.push({ path: file, error: errorMessage(error) });
        }
      }
    }

    return { items, errors };
  }

  async getPreset(id: string): Promise<Preset | undefined> {
    const result = await this.listPresets();
    return result.items.find((preset) => preset.id === id);
  }

  async getCharacterWorldBooks(characterId: string): Promise<WorldBook[]> {
    const books: WorldBook[] = [];
    const character = await this.getCharacter(characterId);
    if (character?.data.character_book) {
      books.push({ ...character.data.character_book, id: `${characterId}_embedded` });
    }

    const worldbookDir = path.join(this.root, '角色卡', characterId, 'worldbooks');
    for (const file of await walkJson(worldbookDir, 20)) {
      try {
        const raw = await fs.readFile(file, 'utf8');
        const book = normalizeWorldBook(JSON.parse(raw), `${characterId}_${stableId(file)}`);
        books.push({ ...book, name: book.name || path.basename(file, path.extname(file)) });
      } catch {
        // Ignore malformed worldbooks here; migration/reporting can surface them later.
      }
    }

    return books;
  }

  async getCharacterVariables(characterId: string): Promise<Record<string, unknown>> {
    const variablesJson = path.join(this.root, '角色卡', characterId, 'variables.json');
    try {
      const raw = await fs.readFile(variablesJson, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }

  async listRegexProfiles(limit = 100): Promise<LegacySummary<RegexProfile>> {
    const roots = [path.join(this.root, 'web-frontend', 'regex'), path.join(this.root, 'presets')];
    const items: RegexProfile[] = [];
    const errors: Array<{ path: string; error: string }> = [];

    for (const root of roots) {
      for (const file of await walkJson(root, limit - items.length)) {
        if (items.length >= limit) break;
        if (!looksLikeAuxiliaryPreset(file) && !path.basename(file).toLowerCase().includes('正则')) continue;
        try {
          const raw = await fs.readFile(file, 'utf8');
          const profile = normalizeRegexProfile(JSON.parse(raw), stableId(file), file);
          if (profile.rules.length > 0) {
            items.push(profile);
          }
        } catch (error) {
          errors.push({ path: file, error: errorMessage(error) });
        }
      }
    }

    return { items, errors };
  }

  async getRegexProfile(id: string): Promise<RegexProfile | undefined> {
    const result = await this.listRegexProfiles();
    return result.items.find((profile) => profile.id === id);
  }
}

async function safeReadDir(dir: string) {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function walkJson(root: string, limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const results: string[] = [];
  const entries = await safeReadDir(root);
  for (const entry of entries) {
    if (results.length >= limit) break;
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...await walkJson(fullPath, limit - results.length));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
      results.push(fullPath);
    }
  }
  return results;
}

function stableId(file: string): string {
  return path.basename(file, path.extname(file)).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 80);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function readCharacterCardFromDir(cardDir: string, id: string): Promise<{ card: CharacterCard; sourceFile: string }> {
  const cardJson = path.join(cardDir, 'card.json');
  try {
    const raw = await fs.readFile(cardJson, 'utf8');
    return { card: normalizeCharacterCard(JSON.parse(raw), id), sourceFile: cardJson };
  } catch {
    // Fall through to SillyTavern PNG cards stored directly in the character directory.
  }

  for (const entry of await safeReadDir(cardDir)) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
    const sourceFile = path.join(cardDir, entry.name);
    try {
      const card = parseCharacterCardPng(await fs.readFile(sourceFile), id);
      return { card, sourceFile };
    } catch {
      // Avatars and generated images are common here; keep searching.
    }
  }

  throw new Error('no parseable card.json or SillyTavern PNG card found');
}
