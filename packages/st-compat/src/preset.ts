import type { Preset, PresetEntry } from '@agent-tavern/shared';

const SAMPLING_KEYS = [
  'temperature',
  'top_p',
  'top_k',
  'min_p',
  'frequency_penalty',
  'presence_penalty',
  'repetition_penalty',
  'max_tokens',
  'context_limit',
  'stream',
] as const;

export function looksLikeAuxiliaryPreset(pathOrName: string): boolean {
  const name = pathOrName.toLowerCase();
  return ['regex', 'quickreply', 'qr', '快速回复'].some((keyword) => name.includes(keyword));
}

export function normalizePreset(input: unknown, id = 'preset', sourceFile?: string): Preset {
  const raw = asRecord(input);
  const prompts = Array.isArray(raw.prompts) ? raw.prompts : [];
  const entries: PresetEntry[] = prompts
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object' && !Array.isArray(item))
    .map((prompt, index) => ({
      id: `${id}_${index}`,
      name: stringValue(prompt.name, `Entry ${index}`),
      role: roleValue(prompt.role),
      content: stringValue(prompt.content),
      marker: Boolean(prompt.marker),
      enabled: prompt.enabled === undefined ? true : Boolean(prompt.enabled),
      injection_position: numberValue(prompt.injection_position, 0),
      injection_depth: numberValue(prompt.injection_depth, 4),
      injection_order: numberValue(prompt.injection_order, 100 + index),
      forbid_overrides: Boolean(prompt.forbid_overrides),
      sourceFile,
    }));

  return {
    id,
    name: stringValue(raw.name, id),
    sourceFile,
    entries,
    params: Object.fromEntries(SAMPLING_KEYS.filter((key) => raw[key] !== undefined).map((key) => [key, raw[key] as number | boolean | string])),
  };
}

export function parsePresetJson(text: string, id?: string, sourceFile?: string): Preset {
  return normalizePreset(JSON.parse(text), id, sourceFile);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function roleValue(value: unknown): PresetEntry['role'] {
  return value === 'user' || value === 'assistant' || value === 'system' ? value : 'system';
}
