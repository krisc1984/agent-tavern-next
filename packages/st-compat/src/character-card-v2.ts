import type { CharacterCard } from '@agent-tavern/shared';
import { Buffer } from 'node:buffer';

const CARD_FIELDS = [
  'name',
  'description',
  'personality',
  'scenario',
  'first_mes',
  'mes_example',
  'creator_notes',
  'system_prompt',
  'post_history_instructions',
  'alternate_greetings',
  'character_book',
  'tags',
  'creator',
  'character_version',
] as const;

export function normalizeCharacterCard(input: unknown, id = 'character'): CharacterCard {
  const raw = asRecord(input);
  const data = asRecord(raw.data ?? raw);
  const extensions = asRecord(data.extensions);

  for (const [key, value] of Object.entries(data)) {
    if (!CARD_FIELDS.includes(key as (typeof CARD_FIELDS)[number]) && key !== 'extensions') {
      extensions[key] = value;
    }
  }

  return {
    id,
    spec: raw.spec === 'chara_card_v2' ? 'chara_card_v2' : 'legacy',
    data: {
      name: stringValue(data.name, id),
      description: stringValue(data.description),
      personality: stringValue(data.personality),
      scenario: stringValue(data.scenario),
      first_mes: stringValue(data.first_mes),
      mes_example: stringValue(data.mes_example),
      creator_notes: optionalString(data.creator_notes),
      system_prompt: optionalString(data.system_prompt),
      post_history_instructions: optionalString(data.post_history_instructions),
      alternate_greetings: stringArray(data.alternate_greetings),
      character_book: data.character_book as CharacterCard['data']['character_book'],
      tags: stringArray(data.tags),
      creator: optionalString(data.creator),
      character_version: optionalString(data.character_version),
      extensions,
    },
  };
}

export function parseCharacterCardJson(text: string, id?: string): CharacterCard {
  return normalizeCharacterCard(JSON.parse(text), id);
}

export function toSillyTavernCharacterCard(card: CharacterCard): Record<string, unknown> {
  const { extensions, ...knownData } = card.data;
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      ...extensions,
      ...knownData,
      extensions,
    },
  };
}

export function exportCharacterCardJson(card: CharacterCard, space = 2): string {
  return JSON.stringify(toSillyTavernCharacterCard(card), null, space);
}

export function parseCharacterCardPng(input: Uint8Array, id?: string): CharacterCard {
  const chunks = extractPngTextChunks(input);
  const chara = chunks.get('chara') ?? chunks.get('ccv3');
  if (!chara) {
    throw new Error('PNG does not contain a SillyTavern chara tEXt chunk');
  }
  return normalizeCharacterCard(parseCharaPayload(chara), id);
}

export function extractPngTextChunks(input: Uint8Array): Map<string, string> {
  const bytes = Buffer.from(input);
  const signature = '89504e470d0a1a0a';
  if (bytes.subarray(0, 8).toString('hex') !== signature) {
    throw new Error('Invalid PNG signature');
  }

  const chunks = new Map<string, string>();
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString('latin1');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new Error(`Malformed PNG chunk: ${type}`);
    }

    if (type === 'tEXt') {
      const data = bytes.subarray(dataStart, dataEnd);
      const separator = data.indexOf(0);
      if (separator > 0) {
        const keyword = data.subarray(0, separator).toString('latin1');
        const text = data.subarray(separator + 1).toString('utf8');
        chunks.set(keyword, text);
      }
    }

    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }

  return chunks;
}

function parseCharaPayload(payload: string): unknown {
  const trimmed = payload.trim();
  const candidates = [
    trimmed,
    decodeBase64(trimmed),
    decodeBase64Url(trimmed),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Continue trying legacy encodings.
    }
  }

  throw new Error('Unable to parse SillyTavern chara payload');
}

function decodeBase64(value: string) {
  try {
    return Buffer.from(value, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function decodeBase64Url(value: string) {
  try {
    return decodeURIComponent(Buffer.from(value, 'base64').toString('utf8'));
  } catch {
    return '';
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
