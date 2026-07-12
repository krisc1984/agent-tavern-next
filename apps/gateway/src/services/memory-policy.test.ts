import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultMemoryPolicy, loadMemoryPolicy, normalizeMemoryPolicy, saveMemoryPolicy } from './memory-policy.js';

const tempRoots: string[] = [];

async function makeTempSettingsRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-tavern-memory-policy-'));
  tempRoots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe('memory policy service', () => {
  it('keeps Tavern memory on and oh-my-pi memory off by default', () => {
    expect(normalizeMemoryPolicy()).toEqual(defaultMemoryPolicy);
    expect(defaultMemoryPolicy).toEqual({
      tavernMemoryEnabled: true,
      ohMyPiMemoryEnabled: false,
      allowRpMemoryToOhMyPi: false,
      retainUserPreferencesToOhMyPi: false,
    });
  });

  it('normalizes partial policy updates without enabling missing privacy switches', () => {
    expect(normalizeMemoryPolicy({ tavernMemoryEnabled: false, ohMyPiMemoryEnabled: true })).toEqual({
      tavernMemoryEnabled: false,
      ohMyPiMemoryEnabled: true,
      allowRpMemoryToOhMyPi: false,
      retainUserPreferencesToOhMyPi: false,
    });
  });

  it('returns defaults when the policy file is absent or invalid', async () => {
    const settingsRoot = await makeTempSettingsRoot();
    expect(await loadMemoryPolicy({ settingsRoot })).toEqual(defaultMemoryPolicy);

    await fs.mkdir(settingsRoot, { recursive: true });
    await fs.writeFile(path.join(settingsRoot, 'memory-policy.json'), '{bad json', 'utf8');

    expect(await loadMemoryPolicy({ settingsRoot })).toEqual(defaultMemoryPolicy);
  });

  it('persists and reloads normalized memory policy from an isolated settings root', async () => {
    const settingsRoot = await makeTempSettingsRoot();
    const policy = normalizeMemoryPolicy({
      tavernMemoryEnabled: false,
      ohMyPiMemoryEnabled: true,
      retainUserPreferencesToOhMyPi: true,
    });

    await saveMemoryPolicy(policy, { settingsRoot });

    expect(JSON.parse(await fs.readFile(path.join(settingsRoot, 'memory-policy.json'), 'utf8'))).toEqual(policy);
    expect(await loadMemoryPolicy({ settingsRoot })).toEqual(policy);
  });
});
