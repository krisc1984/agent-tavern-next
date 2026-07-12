import type { RegexProfile, RegexRule, RegexStage } from '@agent-tavern/shared';

const DEFAULT_STAGE: RegexStage = 'output_post_mvu';

export function normalizeRegexProfile(input: unknown, id = 'regex', sourceFile?: string): RegexProfile {
  const raw = asRecord(input);
  const sourceRules = Array.isArray(input) ? input : Array.isArray(raw.regex_scripts) ? raw.regex_scripts : Array.isArray(raw.rules) ? raw.rules : [];
  const rules: RegexRule[] = sourceRules
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object' && !Array.isArray(item))
    .map((rule, index) => {
      const replaceString = stringValue(rule.replaceString);
      return {
        id: stringValue(rule.id, `${id}_${index}`),
        scriptName: stringValue(rule.scriptName, `Rule ${index}`),
        findRegex: parseRegexSource(stringValue(rule.findRegex)).source,
        replaceString,
        flags: stringValue(rule.flags, parseRegexSource(stringValue(rule.findRegex)).flags || 'gm'),
        enabled: rule.disabled === true ? false : rule.enabled === undefined ? true : Boolean(rule.enabled),
        stage: inferStage(rule),
        order: numberValue(rule.order, index),
        scope: 'all',
        sourceFile,
        warnings: buildWarnings(replaceString),
      };
    });

  return {
    id,
    name: stringValue(raw.name, id),
    sourceFile,
    rules,
  };
}

export function previewRegexRule(rule: RegexRule, input: string): string {
  if (!rule.enabled || !rule.findRegex) {
    return input;
  }
  const regex = new RegExp(rule.findRegex, rule.flags);
  return input.replace(regex, rule.replaceString);
}

function parseRegexSource(value: string): { source: string; flags: string } {
  const match = value.match(/^\/([\s\S]*)\/([dgimsuvy]*)$/);
  if (!match) {
    return { source: value, flags: 'gm' };
  }
  return { source: match[1] ?? '', flags: match[2] || 'gm' };
}

function inferStage(rule: Record<string, unknown>): RegexStage {
  const scriptName = stringValue(rule.scriptName).toLowerCase();
  const explicitStage = rule.stage;
  if (explicitStage === 'input_pre' || explicitStage === 'history_pre' || explicitStage === 'prompt_pre' || explicitStage === 'output_pre_mvu' || explicitStage === 'output_post_mvu' || explicitStage === 'render') {
    return explicitStage;
  }
  if (scriptName.includes('用户') || scriptName.includes('input')) return 'input_pre';
  if (scriptName.includes('思维链') || scriptName.includes('cot') || scriptName.includes('thinking')) return 'output_pre_mvu';
  if (scriptName.includes('美化') || scriptName.includes('折叠') || scriptName.includes('html')) return 'render';
  return DEFAULT_STAGE;
}

function buildWarnings(replaceString: string): string[] {
  const warnings: string[] = [];
  if (/<script[\s>]/i.test(replaceString)) warnings.push('replaceString contains script tag');
  if (/on\w+=/i.test(replaceString)) warnings.push('replaceString contains inline event handler');
  if (/javascript:/i.test(replaceString)) warnings.push('replaceString contains javascript protocol');
  return warnings;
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
