import {
  looksLikeAuxiliaryPreset,
  normalizeCharacterCard,
  normalizePreset,
  normalizeRegexProfile,
  normalizeWorldBook,
  parseCharacterCardPng,
} from '../packages/st-compat/src/index.js';
import type { CharacterCard, Preset, RegexProfile, WorldBook } from '../packages/shared/src/index.js';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

type MigrationKind = 'character' | 'preset' | 'worldbook' | 'regex' | 'variables' | 'asset';

type MigrationItem = {
  kind: MigrationKind;
  id: string;
  source: string;
  target?: string;
  status: 'parsed' | 'copied' | 'skipped' | 'error';
  message?: string;
};

type MigrationReport = {
  generatedAt: string;
  mode: 'dry-run' | 'write';
  legacyRoot: string;
  targetRoot: string;
  totals: Record<MigrationKind | 'errors', number>;
  items: MigrationItem[];
};

const args = new Set(process.argv.slice(2));
const writeMode = args.has('--write');
const legacyRoot = valueArg('--legacy') ?? process.env.AIRP_LEGACY_ROOT ?? 'D:/codebaby/Opencode--AIRP-SillyTavern';
const targetRoot = valueArg('--target') ?? process.cwd();
const dataRoot = path.join(targetRoot, 'data');
const reportRoot = path.join(targetRoot, 'docs', 'migration');
const report: MigrationReport = {
  generatedAt: new Date().toISOString(),
  mode: writeMode ? 'write' : 'dry-run',
  legacyRoot,
  targetRoot,
  totals: {
    character: 0,
    preset: 0,
    worldbook: 0,
    regex: 0,
    variables: 0,
    asset: 0,
    errors: 0,
  },
  items: [],
};

await migrateCharacters();
await migratePresets();
await migrateRegexProfiles();
await writeReports();

console.log(`AIRP migration ${report.mode} complete.`);
console.log(`Parsed/copied: characters=${report.totals.character}, presets=${report.totals.preset}, worldbooks=${report.totals.worldbook}, regex=${report.totals.regex}, variables=${report.totals.variables}, assets=${report.totals.asset}, errors=${report.totals.errors}`);
console.log(`Report: ${path.join(reportRoot, 'airp-migration-report.md')}`);

async function migrateCharacters() {
  const cardsDir = path.join(legacyRoot, '角色卡');
  for (const entry of await safeReadDir(cardsDir)) {
    if (!entry.isDirectory()) continue;
    const id = stableId(entry.name);
    const cardDir = path.join(cardsDir, entry.name);
    try {
      const { card, source } = await readCharacterCardFromDir(cardDir, id);
      await writeJson('character', card.id, source, path.join(dataRoot, 'characters', `${card.id}.json`), card);
      await migrateCharacterVariables(card.id, cardDir);
      await migrateCharacterWorldBooks(card.id, cardDir, card);
      await migrateCharacterAssets(card.id, cardDir);
    } catch (error) {
      addItem({ kind: 'character', id, source: cardDir, status: 'error', message: errorMessage(error) });
    }
  }
}

async function migrateCharacterVariables(characterId: string, cardDir: string) {
  const source = path.join(cardDir, 'variables.json');
  if (!existsSync(source)) return;
  try {
    const parsed = JSON.parse(await readFile(source, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      addItem({ kind: 'variables', id: characterId, source, status: 'skipped', message: 'variables.json is not an object' });
      return;
    }
    await writeJson('variables', characterId, source, path.join(dataRoot, 'variables', `${characterId}.json`), parsed);
  } catch (error) {
    addItem({ kind: 'variables', id: characterId, source, status: 'error', message: errorMessage(error) });
  }
}

async function migrateCharacterWorldBooks(characterId: string, cardDir: string, card: CharacterCard) {
  if (card.data.character_book) {
    const embedded: WorldBook = { ...card.data.character_book, id: `${characterId}_embedded` };
    await writeJson('worldbook', embedded.id, path.join(cardDir, 'card.json#character_book'), path.join(dataRoot, 'worldbooks', `${embedded.id}.json`), embedded);
  }

  const worldbookDir = path.join(cardDir, 'worldbooks');
  for (const file of await walkJson(worldbookDir, 100)) {
    try {
      const id = `${characterId}_${stableId(file)}`;
      const book = normalizeWorldBook(JSON.parse(await readFile(file, 'utf8')), id);
      await writeJson('worldbook', book.id, file, path.join(dataRoot, 'worldbooks', `${book.id}.json`), book);
    } catch (error) {
      addItem({ kind: 'worldbook', id: stableId(file), source: file, status: 'error', message: errorMessage(error) });
    }
  }
}

async function migrateCharacterAssets(characterId: string, cardDir: string) {
  for (const entry of await safeReadDir(cardDir)) {
    if (!entry.isFile()) continue;
    if (!/\.(png|jpg|jpeg|webp|gif)$/i.test(entry.name)) continue;
    const source = path.join(cardDir, entry.name);
    const initialTarget = path.join(dataRoot, 'assets', 'characters', characterId, entry.name);
    const { id, target, message } = resolveAssetTarget(`${characterId}/${entry.name}`, initialTarget);
    if (writeMode) {
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    }
    addItem({ kind: 'asset', id, source, target, status: writeMode ? 'copied' : 'parsed', message });
  }
}

async function migratePresets() {
  const roots = [path.join(legacyRoot, 'presets'), path.join(legacyRoot, '预设')];
  for (const root of roots) {
    for (const file of await walkJson(root, 500)) {
      if (looksLikeAuxiliaryPreset(file)) continue;
      try {
        const preset: Preset = normalizePreset(JSON.parse(await readFile(file, 'utf8')), stableId(file), file);
        if (preset.entries.length === 0) {
          addItem({ kind: 'preset', id: stableId(file), source: file, status: 'skipped', message: 'no prompt entries' });
          continue;
        }
        await writeJson('preset', preset.id, file, path.join(dataRoot, 'presets', `${preset.id}.json`), preset);
      } catch (error) {
        addItem({ kind: 'preset', id: stableId(file), source: file, status: 'error', message: errorMessage(error) });
      }
    }
  }
}

async function migrateRegexProfiles() {
  const roots = [path.join(legacyRoot, 'web-frontend', 'regex'), path.join(legacyRoot, 'presets')];
  for (const root of roots) {
    for (const file of await walkJson(root, 500)) {
      if (!looksLikeAuxiliaryPreset(file) && !path.basename(file).toLowerCase().includes('正则')) continue;
      try {
        const profile: RegexProfile = normalizeRegexProfile(JSON.parse(await readFile(file, 'utf8')), stableId(file), file);
        if (profile.rules.length === 0) {
          addItem({ kind: 'regex', id: stableId(file), source: file, status: 'skipped', message: 'no regex rules' });
          continue;
        }
        await writeJson('regex', profile.id, file, path.join(dataRoot, 'regex', `${profile.id}.json`), profile);
      } catch (error) {
        addItem({ kind: 'regex', id: stableId(file), source: file, status: 'error', message: errorMessage(error) });
      }
    }
  }
}

async function writeJson(kind: MigrationKind, id: string, source: string, target: string, value: unknown) {
  const resolved = resolveJsonTarget(id, target);
  if (writeMode) {
    await mkdir(path.dirname(resolved.target), { recursive: true });
    await writeFile(resolved.target, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  }
  addItem({ kind, id: resolved.id, source, target: resolved.target, status: writeMode ? 'copied' : 'parsed', message: resolved.message });
}

function resolveJsonTarget(id: string, target: string) {
  if (!existsSync(target)) return { id, target };
  const parsed = path.parse(target);
  for (let index = 1; index < 10_000; index += 1) {
    const nextId = `${id}_${index}`;
    const nextTarget = path.join(parsed.dir, `${nextId}${parsed.ext}`);
    if (!existsSync(nextTarget)) {
      return {
        id: nextId,
        target: nextTarget,
        message: `conflict: ${path.basename(target)} exists; resolved as ${path.basename(nextTarget)}`,
      };
    }
  }
  throw new Error(`unable to resolve migration conflict for ${target}`);
}

function resolveAssetTarget(id: string, target: string) {
  if (!existsSync(target)) return { id, target };
  const parsed = path.parse(target);
  for (let index = 1; index < 10_000; index += 1) {
    const nextName = `${parsed.name}_${index}${parsed.ext}`;
    const nextTarget = path.join(parsed.dir, nextName);
    if (!existsSync(nextTarget)) {
      return {
        id: `${path.dirname(id).replace(/\\/g, '/')}/${nextName}`,
        target: nextTarget,
        message: `conflict: ${path.basename(target)} exists; resolved as ${nextName}`,
      };
    }
  }
  throw new Error(`unable to resolve migration asset conflict for ${target}`);
}

function addItem(item: MigrationItem) {
  report.items.push(item);
  if (item.status === 'error') {
    report.totals.errors += 1;
    return;
  }
  if (item.status === 'parsed' || item.status === 'copied') {
    report.totals[item.kind] += 1;
  }
}

async function writeReports() {
  await mkdir(reportRoot, { recursive: true });
  await writeFile(path.join(reportRoot, 'airp-migration-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeFile(path.join(reportRoot, 'airp-migration-report.md'), renderMarkdownReport(), 'utf8');
}

function renderMarkdownReport() {
  const rows = report.items
    .slice(0, 300)
    .map((item) => `| ${item.kind} | ${item.status} | ${escapeCell(item.id)} | ${escapeCell(item.source)} | ${escapeCell(item.target ?? '')} | ${escapeCell(item.message ?? '')} |`)
    .join('\n');

  return [
    '# AIRP Migration Report',
    '',
    `- Generated: ${report.generatedAt}`,
    `- Mode: ${report.mode}`,
    `- Legacy root: \`${report.legacyRoot}\``,
    `- Target root: \`${report.targetRoot}\``,
    '',
    '## Totals',
    '',
    `- Characters: ${report.totals.character}`,
    `- Presets: ${report.totals.preset}`,
    `- Worldbooks: ${report.totals.worldbook}`,
    `- Regex profiles: ${report.totals.regex}`,
    `- Variables: ${report.totals.variables}`,
    `- Assets: ${report.totals.asset}`,
    `- Errors: ${report.totals.errors}`,
    '',
    '## Items',
    '',
    '| Kind | Status | ID | Source | Target | Message |',
    '|---|---|---|---|---|---|',
    rows || '| - | - | - | - | - | no items |',
    '',
  ].join('\n');
}

async function safeReadDir(dir: string) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function walkJson(root: string, limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const results: string[] = [];
  for (const entry of await safeReadDir(root)) {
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

function valueArg(name: string) {
  const prefix = `${name}=`;
  return process.argv.slice(2).find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function stableId(value: string) {
  return path.basename(value, path.extname(value)).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 80);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function readCharacterCardFromDir(cardDir: string, id: string): Promise<{ card: CharacterCard; source: string }> {
  const cardJson = path.join(cardDir, 'card.json');
  if (existsSync(cardJson)) {
    const card = normalizeCharacterCard(JSON.parse(await readFile(cardJson, 'utf8')), id);
    return { card, source: cardJson };
  }

  for (const entry of await safeReadDir(cardDir)) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
    const source = path.join(cardDir, entry.name);
    try {
      const card = parseCharacterCardPng(await readFile(source), id);
      return { card, source };
    } catch {
      // Ignore avatars/generated images; only SillyTavern PNG cards contain chara metadata.
    }
  }

  throw new Error('no parseable card.json or SillyTavern PNG card found');
}

function escapeCell(value: string) {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}
