import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const legacyRoot = 'D:/codebaby/Opencode--AIRP-SillyTavern';
const repoRoot = path.resolve(import.meta.dirname, '..');
const migrateScript = path.join(repoRoot, 'scripts', 'migrate-airp.ts');

describe('AIRP migration script', () => {
  it('generates a dry-run report from the real legacy sample tree without writing data assets', () => {
    const targetRoot = mkdtempSync(path.join(tmpdir(), 'agent-tavern-migration-'));
    try {
      const output = execFileSync(
        process.execPath,
        ['--import', 'tsx', migrateScript, `--legacy=${legacyRoot}`, `--target=${targetRoot}`],
        { cwd: repoRoot, encoding: 'utf8' },
      );

      expect(output).toContain('AIRP migration dry-run complete.');

      const reportPath = path.join(targetRoot, 'docs', 'migration', 'airp-migration-report.json');
      expect(existsSync(reportPath)).toBe(true);
      const report = JSON.parse(readFileSync(reportPath, 'utf8')) as {
        mode: string;
        totals: Record<string, number>;
        items: Array<{ kind: string; status: string; source: string; target?: string }>;
      };

      expect(report.mode).toBe('dry-run');
      expect(report.totals.errors).toBe(0);
      expect(report.totals.character).toBeGreaterThan(0);
      expect(report.totals.preset).toBeGreaterThan(0);
      expect(report.totals.regex).toBeGreaterThan(0);
      expect(report.items.some((item) => item.kind === 'character' && item.status === 'parsed')).toBe(true);
      expect(existsSync(path.join(targetRoot, 'data', 'characters'))).toBe(false);
    } finally {
      rmSync(targetRoot, { recursive: true, force: true });
    }
  }, 30_000);

  it('does not overwrite existing data assets in write mode and reports conflict resolution', () => {
    const targetRoot = mkdtempSync(path.join(tmpdir(), 'agent-tavern-migration-conflict-'));
    try {
      const charactersDir = path.join(targetRoot, 'data', 'characters');
      mkdirSync(charactersDir, { recursive: true });
      const existingCharacter = path.join(charactersDir, 'card-1.json');
      writeFileSync(existingCharacter, '{"id":"keep-me"}\n', 'utf8');

      execFileSync(
        process.execPath,
        ['--import', 'tsx', migrateScript, '--write', `--legacy=${legacyRoot}`, `--target=${targetRoot}`],
        { cwd: repoRoot, encoding: 'utf8' },
      );

      expect(readFileSync(existingCharacter, 'utf8')).toBe('{"id":"keep-me"}\n');
      expect(existsSync(path.join(charactersDir, 'card-1_1.json'))).toBe(true);

      const reportPath = path.join(targetRoot, 'docs', 'migration', 'airp-migration-report.json');
      const report = JSON.parse(readFileSync(reportPath, 'utf8')) as {
        items: Array<{ kind: string; id: string; status: string; message?: string }>;
      };
      expect(report.items).toContainEqual(expect.objectContaining({
        kind: 'character',
        id: 'card-1_1',
        status: 'copied',
        message: expect.stringContaining('conflict'),
      }));
    } finally {
      rmSync(targetRoot, { recursive: true, force: true });
    }
  }, 30_000);
});
