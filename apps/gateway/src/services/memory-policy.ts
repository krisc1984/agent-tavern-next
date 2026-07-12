import { promises as fs } from 'node:fs';
import path from 'node:path';
import { resolveDataPath } from './security-policy.js';

export type MemoryPolicy = {
  tavernMemoryEnabled: boolean;
  ohMyPiMemoryEnabled: boolean;
  allowRpMemoryToOhMyPi: boolean;
  retainUserPreferencesToOhMyPi: boolean;
};

export const defaultMemoryPolicy: MemoryPolicy = {
  tavernMemoryEnabled: true,
  ohMyPiMemoryEnabled: false,
  allowRpMemoryToOhMyPi: false,
  retainUserPreferencesToOhMyPi: false,
};

type MemoryPolicyStoreOptions = {
  settingsRoot?: string;
};

export function normalizeMemoryPolicy(input: Partial<MemoryPolicy> = {}): MemoryPolicy {
  return {
    tavernMemoryEnabled: input.tavernMemoryEnabled ?? defaultMemoryPolicy.tavernMemoryEnabled,
    ohMyPiMemoryEnabled: input.ohMyPiMemoryEnabled ?? defaultMemoryPolicy.ohMyPiMemoryEnabled,
    allowRpMemoryToOhMyPi: input.allowRpMemoryToOhMyPi ?? defaultMemoryPolicy.allowRpMemoryToOhMyPi,
    retainUserPreferencesToOhMyPi: input.retainUserPreferencesToOhMyPi ?? defaultMemoryPolicy.retainUserPreferencesToOhMyPi,
  };
}

export async function loadMemoryPolicy(options: MemoryPolicyStoreOptions = {}): Promise<MemoryPolicy> {
  try {
    const parsed = JSON.parse(await fs.readFile(memoryPolicyPath(options), 'utf8')) as Partial<MemoryPolicy>;
    return normalizeMemoryPolicy(parsed);
  } catch {
    return defaultMemoryPolicy;
  }
}

export async function saveMemoryPolicy(policy: MemoryPolicy, options: MemoryPolicyStoreOptions = {}) {
  const settingsRoot = options.settingsRoot ?? resolveDataPath('settings');
  await fs.mkdir(settingsRoot, { recursive: true });
  await fs.writeFile(memoryPolicyPath(options), `${JSON.stringify(policy, null, 2)}\n`, 'utf8');
}

function memoryPolicyPath(options: MemoryPolicyStoreOptions = {}) {
  return options.settingsRoot ? path.join(options.settingsRoot, 'memory-policy.json') : resolveDataPath('settings', 'memory-policy.json');
}
