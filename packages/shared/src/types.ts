export type ChatRole = 'system' | 'user' | 'assistant';

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  rawContent?: string;
  createdAt: string;
};

export type CharacterCard = {
  id: string;
  spec: 'chara_card_v2' | 'legacy' | 'text';
  data: {
    name: string;
    description: string;
    personality: string;
    scenario: string;
    first_mes: string;
    mes_example: string;
    creator_notes?: string;
    system_prompt?: string;
    post_history_instructions?: string;
    alternate_greetings: string[];
    character_book?: WorldBook;
    tags: string[];
    creator?: string;
    character_version?: string;
    extensions: Record<string, unknown>;
  };
  assets?: {
    avatar?: string;
    relationAvatars?: Record<string, string>;
  };
};

export type PresetEntry = {
  id: string;
  name: string;
  role: ChatRole;
  content: string;
  marker: boolean;
  enabled: boolean;
  injection_position: number;
  injection_depth: number;
  injection_order: number;
  forbid_overrides: boolean;
  sourceFile?: string;
};

export type Preset = {
  id: string;
  name: string;
  sourceFile?: string;
  entries: PresetEntry[];
  params: Record<string, number | boolean | string>;
};

export type WorldBookEntry = {
  uid: string | number;
  key: string[];
  keysecondary: string[];
  comment: string;
  content: string;
  constant: boolean;
  selective: boolean;
  order: number;
  position: number;
  disable: boolean;
  probability: number;
  useProbability: boolean;
  depth: number;
  role: number;
  group?: string;
  scanDepth?: number | null;
  caseSensitive?: boolean | null;
  matchWholeWords?: boolean | null;
  sticky?: number;
  cooldown?: number;
  delay?: number;
  extensions?: Record<string, unknown>;
};

export type WorldBook = {
  id: string;
  name: string;
  description?: string;
  entries: WorldBookEntry[];
  extensions?: Record<string, unknown>;
};

export type RegexStage =
  | 'input_pre'
  | 'history_pre'
  | 'prompt_pre'
  | 'output_pre_mvu'
  | 'output_post_mvu'
  | 'render';

export type RegexRule = {
  id: string;
  scriptName: string;
  findRegex: string;
  replaceString: string;
  flags: string;
  enabled: boolean;
  stage: RegexStage;
  order: number;
  scope: 'user' | 'assistant' | 'system' | 'all';
  sourceFile?: string;
  warnings?: string[];
};

export type RegexProfile = {
  id: string;
  name: string;
  sourceFile?: string;
  rules: RegexRule[];
};

export type PromptBlock = {
  id: string;
  label: string;
  source: string;
  content: string;
  enabled: boolean;
  estimatedTokens: number;
};

export type CompiledPrompt = {
  system: string;
  messages: ChatMessage[];
  blocks: PromptBlock[];
  summary: {
    totalEstimatedTokens: number;
    blockCount: number;
    warnings: string[];
  };
};

export type TavernSession = {
  id: string;
  characterId: string;
  personaId: string;
  presetId?: string;
  regexProfileId?: string;
  worldbookIds: string[];
  state: 'idle' | 'running' | 'waiting_tool' | 'done' | 'error';
  createdAt: string;
  updatedAt: string;
};
