import path from 'node:path';

export const DATA_ROOT = path.resolve(process.cwd(), 'data');

export const RP_TOOL_ALLOWLIST = [
  'llm.prompt',
  'memory.read',
  'memory.write',
  'variables.read',
  'variables.write',
  'worldbook.read',
  'regex.apply',
  'event.stream',
] as const;

export type RpAllowedTool = typeof RP_TOOL_ALLOWLIST[number];

export function rpSecurityPolicy() {
  return {
    mode: 'rp-restricted',
    dataRoot: DATA_ROOT,
    allowedTools: [...RP_TOOL_ALLOWLIST],
    deniedByDefault: true,
  };
}

export function assertSafeStorageId(value: string, label: string) {
  if (value === '.' || value === '..') {
    throw new Error(`${label} contains unsafe characters`);
  }
  if (!/^[\p{L}\p{N}_.-]+$/u.test(value)) {
    throw new Error(`${label} contains unsafe characters`);
  }
}

export function resolveDataPath(...segments: string[]) {
  for (const [index, segment] of segments.entries()) {
    assertSafeStorageId(segment, `path segment ${index + 1}`);
  }

  const target = path.resolve(DATA_ROOT, ...segments);
  if (target !== DATA_ROOT && !target.startsWith(`${DATA_ROOT}${path.sep}`)) {
    throw new Error('resolved path escapes data root');
  }
  return target;
}
