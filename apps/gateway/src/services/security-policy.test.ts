import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { DATA_ROOT, RP_TOOL_ALLOWLIST, resolveDataPath, rpSecurityPolicy } from './security-policy.js';

describe('RP security policy', () => {
  it('exposes a deny-by-default RP tool allowlist', () => {
    const policy = rpSecurityPolicy();
    expect(policy.deniedByDefault).toBe(true);
    expect(policy.allowedTools).toEqual([...RP_TOOL_ALLOWLIST]);
    expect(policy.allowedTools).toContain('memory.read');
    expect(policy.allowedTools).toContain('regex.apply');
  });

  it('keeps resolved storage paths inside data root', () => {
    const target = resolveDataPath('memory', 'session_1', 'project.md');
    expect(target).toBe(path.resolve(DATA_ROOT, 'memory', 'session_1', 'project.md'));
    expect(target.startsWith(`${DATA_ROOT}${path.sep}`)).toBe(true);
  });

  it('rejects unsafe path segments', () => {
    expect(() => resolveDataPath('memory', '..', 'project.md')).toThrow('unsafe');
    expect(() => resolveDataPath('memory/session_1')).toThrow('unsafe');
    expect(() => resolveDataPath('memory', 'session_1', 'project?.md')).toThrow('unsafe');
  });
});
