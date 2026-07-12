import type { CharacterCard, ChatMessage, CompiledPrompt, Preset, PromptBlock, WorldBookEntry } from '@agent-tavern/shared';

export type AssemblePromptInput = {
  character: CharacterCard;
  preset?: Preset;
  activatedLore?: WorldBookEntry[];
  history?: ChatMessage[];
  userMessage: string;
  variables?: Record<string, unknown>;
  memory?: {
    project?: string;
    reference?: string;
    user?: string;
    storyPlan?: string;
  };
  persona?: {
    name: string;
    description?: string;
  };
};

export function assemblePrompt(input: AssemblePromptInput): CompiledPrompt {
  const char = input.character.data;
  const userName = input.persona?.name || 'User';
  const warnings: string[] = [];
  const macroContext: MacroContext = {
    values: {
      char: char.name,
      user: userName,
      scenario: char.scenario,
      personality: char.personality,
      original: input.userMessage,
    },
    variables: input.variables ?? {},
    warnings,
  };
  const presetEntries = [...(input.preset?.entries ?? [])]
    .filter((entry) => entry.enabled)
    .sort((a, b) => a.injection_order - b.injection_order);

  const blocks: PromptBlock[] = [
    block('main', 'main', 'default', char.system_prompt || "Write {{char}}'s next reply in a fictional chat between {{char}} and {{user}}."),
    block('worldInfoBefore', 'worldInfoBefore', 'worldbook', loreForPosition(input.activatedLore, 0)),
    block('memoryProject', 'memoryProject', 'memory/project.md', input.memory?.project || ''),
    block('memoryReference', 'memoryReference', 'memory/reference.md', input.memory?.reference || ''),
    block('memoryUser', 'memoryUser', 'memory/user.md', input.memory?.user || ''),
    block('memoryStoryPlan', 'memoryStoryPlan', 'memory/story_plan.md', input.memory?.storyPlan || ''),
    block('personaDescription', 'personaDescription', 'persona', input.persona?.description || ''),
    block('charDescription', 'charDescription', 'character', char.description),
    block('charPersonality', 'charPersonality', 'character', char.personality),
    block('scenario', 'scenario', 'character', char.scenario),
    block('preset', 'preset', input.preset?.name || 'preset', presetEntries.map((entry) => entry.content).join('\n\n')),
    block('worldInfoAfter', 'worldInfoAfter', 'worldbook', loreForPosition(input.activatedLore, 1)),
    block('dialogueExamples', 'dialogueExamples', 'character', char.mes_example),
    block('postHistoryInstructions', 'postHistoryInstructions', 'character/preset', char.post_history_instructions || ''),
  ].map((item) => ({
    ...item,
    content: resolveMacros(item.content, macroContext),
  }));

  const enabledBlocks = blocks.filter((item) => item.enabled && item.content.trim());
  const system = enabledBlocks.map((item) => item.content.trim()).join('\n\n');
  const messages: ChatMessage[] = [
    ...(input.history ?? []),
    {
      id: `user_${Date.now()}`,
      role: 'user',
      content: resolveMacros(input.userMessage, macroContext),
      createdAt: new Date().toISOString(),
    },
  ];

  const totalEstimatedTokens = enabledBlocks.reduce((sum, item) => sum + item.estimatedTokens, 0)
    + estimateTokens(messages.map((message) => message.content).join('\n'));

  return {
    system,
    messages,
    blocks: enabledBlocks,
    summary: {
      totalEstimatedTokens,
      blockCount: enabledBlocks.length,
      warnings,
    },
  };
}

function block(id: string, label: string, source: string, content: string): PromptBlock {
  return {
    id,
    label,
    source,
    content,
    enabled: Boolean(content && content.trim()),
    estimatedTokens: estimateTokens(content),
  };
}

function loreForPosition(entries: WorldBookEntry[] = [], position: number): string {
  return entries.filter((entry) => !entry.disable && entry.position === position).map((entry) => entry.content).join('\n\n');
}

type MacroContext = {
  values: Record<string, string>;
  variables: Record<string, unknown>;
  warnings: string[];
};

function resolveMacros(content: string, context: MacroContext): string {
  return content.replace(/\{\{([^}]+)\}\}/g, (full, key: string) => {
    const normalized = key.trim();
    if (normalized in context.values) {
      return context.values[normalized];
    }
    if (normalized.startsWith('getvar::')) {
      const path = normalized.slice('getvar::'.length).trim();
      const value = getVariableAtPath(context.variables, path);
      if (value === undefined) {
        context.warnings.push(`Missing variable macro: ${full}`);
        return '';
      }
      return stringifyMacroValue(value);
    }
    if (normalized.startsWith('outlet::')) {
      context.warnings.push(`Reserved outlet macro: ${full}`);
      return full;
    }
    context.warnings.push(`Unknown macro: ${full}`);
    return full;
  });
}

function getVariableAtPath(variables: Record<string, unknown>, path: string): unknown {
  if (!path) return undefined;
  const parts = path.startsWith('/')
    ? path.split('/').slice(1).map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~')).filter(Boolean)
    : path.split('.').map((part) => part.trim()).filter(Boolean);

  let current: unknown = variables;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function stringifyMacroValue(value: unknown): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function estimateTokens(content: string): number {
  return Math.ceil(content.length / 3.5);
}
