import type { WorldBook, WorldBookEntry } from '@agent-tavern/shared';

export function normalizeWorldBook(input: unknown, id = 'worldbook'): WorldBook {
  const raw = asRecord(input);
  const entriesSource = Array.isArray(raw.entries)
    ? raw.entries
    : raw.entries && typeof raw.entries === 'object'
      ? Object.values(raw.entries)
      : [];

  const entries: WorldBookEntry[] = entriesSource
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object' && !Array.isArray(item))
    .map((entry, index) => ({
      uid: entry.uid as string | number | undefined ?? index,
      key: stringArray(entry.key),
      keysecondary: stringArray(entry.keysecondary),
      comment: stringValue(entry.comment),
      content: stringValue(entry.content),
      constant: Boolean(entry.constant),
      selective: Boolean(entry.selective),
      order: numberValue(entry.order, 100),
      position: numberValue(entry.position, 1),
      disable: Boolean(entry.disable),
      probability: numberValue(entry.probability, 100),
      useProbability: entry.useProbability === undefined ? false : Boolean(entry.useProbability),
      depth: numberValue(entry.depth, 0),
      role: numberValue(entry.role, 0),
      group: optionalString(entry.group),
      scanDepth: nullableNumber(entry.scanDepth),
      caseSensitive: nullableBoolean(entry.caseSensitive),
      matchWholeWords: nullableBoolean(entry.matchWholeWords),
      sticky: numberValue(entry.sticky, 0),
      cooldown: numberValue(entry.cooldown, 0),
      delay: numberValue(entry.delay, 0),
      extensions: collectExtensions(entry),
    }));

  return {
    id,
    name: stringValue(raw.name, id),
    description: optionalString(raw.description),
    entries,
    extensions: collectExtensions(raw),
  };
}

export function toSillyTavernWorldBook(worldbook: WorldBook): Record<string, unknown> {
  const entries = Object.fromEntries(
    worldbook.entries.map((entry) => [
      String(entry.uid),
      {
        ...(entry.extensions ?? {}),
        uid: entry.uid,
        key: entry.key,
        keysecondary: entry.keysecondary,
        comment: entry.comment,
        content: entry.content,
        constant: entry.constant,
        selective: entry.selective,
        order: entry.order,
        position: entry.position,
        disable: entry.disable,
        probability: entry.probability,
        useProbability: entry.useProbability,
        depth: entry.depth,
        role: entry.role,
        group: entry.group,
        scanDepth: entry.scanDepth,
        caseSensitive: entry.caseSensitive,
        matchWholeWords: entry.matchWholeWords,
        sticky: entry.sticky,
        cooldown: entry.cooldown,
        delay: entry.delay,
      },
    ]),
  );

  return {
    ...(worldbook.extensions ?? {}),
    name: worldbook.name,
    description: worldbook.description,
    entries,
  };
}

export function exportWorldBookJson(worldbook: WorldBook, space = 2): string {
  return JSON.stringify(toSillyTavernWorldBook(worldbook), null, space);
}

function collectExtensions(value: Record<string, unknown>): Record<string, unknown> {
  const known = new Set(['uid', 'key', 'keysecondary', 'comment', 'content', 'constant', 'selective', 'order', 'position', 'disable', 'probability', 'useProbability', 'depth', 'role', 'group', 'scanDepth', 'caseSensitive', 'matchWholeWords', 'sticky', 'cooldown', 'delay', 'name', 'description', 'entries', 'extensions']);
  const explicit = asRecord(value.extensions);
  return {
    ...Object.fromEntries(Object.entries(value).filter(([key]) => !known.has(key))),
    ...explicit,
  };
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

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nullableBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}
