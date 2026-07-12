import {
  Archive,
  AudioLines,
  Bot,
  BookOpen,
  Boxes,
  ChevronDown,
  CircleDot,
  Crosshair,
  Dices,
  Gamepad2,
  Gem,
  Image,
  Map,
  MapPin,
  MessageCircle,
  Network,
  Pause,
  Play,
  Plus,
  Radio,
  ScrollText,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  Swords,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, FormEvent, ReactNode, SetStateAction } from 'react';
import type { CharacterCard as TavernCharacterCard, ChatMessage, CompiledPrompt, Preset, RegexStage, TavernEvent, TavernSession } from '@agent-tavern/shared';

type SessionPayload = {
  ok: boolean;
  session: TavernSession;
  messages?: ChatMessage[];
  events?: TavernEvent[];
  compiled?: CompiledPrompt;
  activatedLore?: ActivatedLoreItem[];
};

type ContextPayload = {
  ok: boolean;
  compiled?: CompiledPrompt;
  activatedLore?: ActivatedLoreItem[];
};

type VariablesPayload = {
  ok: boolean;
  variables?: Record<string, unknown>;
  error?: string;
};

type MemoryFile = 'project.md' | 'reference.md' | 'feedback.md' | 'user.md' | 'story_plan.md' | 'relations.md' | 'events.md' | 'goals.md' | 'worldbook-index.json';

type MemoryPayload = {
  ok: boolean;
  file?: MemoryFile;
  content?: string;
  error?: string;
};

type GreetingsPayload = {
  ok: boolean;
  greetings?: string[];
  selectedIndex?: number;
  session?: TavernSession;
  messages?: ChatMessage[];
  error?: string;
};

type MemoryPolicy = {
  tavernMemoryEnabled: boolean;
  ohMyPiMemoryEnabled: boolean;
  allowRpMemoryToOhMyPi: boolean;
  retainUserPreferencesToOhMyPi: boolean;
};

type MemoryPolicyPayload = {
  ok: boolean;
  policy?: MemoryPolicy;
  error?: string;
};

const memoryFiles: MemoryFile[] = ['project.md', 'reference.md', 'feedback.md', 'user.md', 'story_plan.md', 'relations.md', 'events.md', 'goals.md', 'worldbook-index.json'];

type SessionWorldbooksPayload = {
  ok: boolean;
  worldbooks?: Array<{
    id: string;
    name: string;
    entries: Array<{
      uid: string | number;
      comment: string;
      keys: string[];
      secondaryKeys: string[];
      constant: boolean;
      selective: boolean;
      disabled: boolean;
      order: number;
      position: number;
      estimatedTokens: number;
      content: string;
      preview: string;
    }>;
  }>;
};

type WorldbookEntryDraft = {
  content: string;
  keys: string;
  secondaryKeys: string;
};

type RegexRuleDraft = {
  scriptName: string;
  findRegex: string;
  replaceString: string;
  flags: string;
  stage: RegexStage;
  order: string;
  enabled: boolean;
};

type RegexPreviewPayload = {
  ok: boolean;
  input?: string;
  output?: string;
  traces?: RegexTraceItem[];
  error?: string;
};

type WorldbookPreviewPayload = {
  ok: boolean;
  worldbooks?: SessionWorldbooksPayload['worldbooks'];
  activatedLore?: ActivatedLoreItem[];
  error?: string;
};

type ActivatedLoreItem = {
  uid: string | number;
  comment: string;
  keys: string[];
  secondaryKeys: string[];
  constant: boolean;
  selective: boolean;
  order: number;
  position: number;
  estimatedTokens: number;
};

type RegexTraceItem = {
  stage: string;
  ruleName: string;
  beforeHash: string;
  afterHash: string;
  skipped?: boolean;
  reason?: string;
};

type MvuChangeItem = {
  op: string;
  path: string;
  from?: string;
  value?: unknown;
};

type SessionHistoryItem = TavernSession & {
  title: string;
  messageCount: number;
  lastMessageAt: string;
  preview: string;
};

type CharacterDraft = {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  mes_example: string;
  alternate_greetings: string;
};

type GameMode = {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

type GameCharacterCard = {
  name: string;
  title: string;
  level: string;
  image: string;
  active?: boolean;
};

type LegacyCharacterItem = {
  id: string;
  spec?: TavernCharacterCard['spec'];
  data: {
    name: string;
    description: string;
    personality?: string;
    scenario?: string;
    first_mes?: string;
    mes_example?: string;
    alternate_greetings?: string[];
    creator_notes?: string;
    system_prompt?: string;
    post_history_instructions?: string;
    tags?: string[];
    creator?: string;
    character_version?: string;
    extensions?: Record<string, unknown>;
  };
  assets?: TavernCharacterCard['assets'];
  source?: 'legacy' | 'data';
  sourceFile?: string;
};

type LegacyPresetItem = Pick<Preset, 'id' | 'name' | 'entries' | 'params'>;

type LegacyRegexProfileItem = {
  id: string;
  name: string;
  rules: Array<{
    id: string;
    scriptName: string;
    findRegex: string;
    replaceString: string;
    flags: string;
    stage: RegexStage;
    order: number;
    enabled: boolean;
    warnings?: string[];
  }>;
};

const regexStages: RegexStage[] = ['input_pre', 'history_pre', 'prompt_pre', 'output_pre_mvu', 'output_post_mvu', 'render'];

const gameModes: GameMode[] = [
  { id: 'story', label: '剧情模式', description: '沉浸叙事体验', icon: ScrollText },
  { id: 'explore', label: '探索模式', description: '自由探索世界', icon: MapPin },
  { id: 'combat', label: '战斗模式', description: '策略战斗推演', icon: Swords },
  { id: 'sandbox', label: '沙盒模式', description: '开放构建世界', icon: Boxes },
];

const characters: GameCharacterCard[] = [
  {
    name: '艾琳娜',
    title: '星语者',
    level: 'Lv. 18 法师',
    active: true,
    image: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Elena&backgroundColor=3d2238,493f71&radius=18',
  },
  {
    name: '亚瑟',
    title: '晨曦之剑',
    level: 'Lv. 20 骑士',
    image: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Arthur&backgroundColor=3a2d1f,58412a&radius=18',
  },
  {
    name: '莉莉丝',
    title: '暗影旅者',
    level: 'Lv. 16 刺客',
    image: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Lilith&backgroundColor=232946,473151&radius=18',
  },
];

const chatHistory = [
  { title: '与艾琳娜的对话', time: '10:30' },
  { title: '探索古代图书馆', time: '昨天' },
  { title: '战斗：暗影之门', time: '3天前' },
  { title: '解谜：星象仪', time: '5天前' },
  { title: '初次相遇', time: '1周前' },
];

const emptyCharacterDraft: CharacterDraft = {
  name: '',
  description: '',
  personality: '',
  scenario: '',
  first_mes: '',
  mes_example: '',
  alternate_greetings: '',
};

function draftFromCharacter(character?: LegacyCharacterItem): CharacterDraft {
  if (!character) return emptyCharacterDraft;
  return {
    name: character.data.name ?? '',
    description: character.data.description ?? '',
    personality: character.data.personality ?? '',
    scenario: character.data.scenario ?? '',
    first_mes: character.data.first_mes ?? '',
    mes_example: character.data.mes_example ?? '',
    alternate_greetings: (character.data.alternate_greetings ?? []).join('\n---\n'),
  };
}

function characterFromDraft(base: LegacyCharacterItem, draft: CharacterDraft): TavernCharacterCard {
  return {
    id: base.id,
    spec: base.spec ?? 'chara_card_v2',
    data: {
      name: draft.name.trim() || base.data.name || base.id,
      description: draft.description,
      personality: draft.personality,
      scenario: draft.scenario,
      first_mes: draft.first_mes,
      mes_example: draft.mes_example,
      creator_notes: base.data.creator_notes,
      system_prompt: base.data.system_prompt,
      post_history_instructions: base.data.post_history_instructions,
      alternate_greetings: draft.alternate_greetings
        .split(/\n---\n/g)
        .map((item) => item.trim())
        .filter(Boolean),
      tags: base.data.tags ?? [],
      creator: base.data.creator,
      character_version: base.data.character_version,
      extensions: base.data.extensions ?? {},
    },
    assets: base.assets,
  };
}

function draftFromWorldbookEntry(entry?: NonNullable<SessionWorldbooksPayload['worldbooks']>[number]['entries'][number]): WorldbookEntryDraft {
  return {
    content: entry?.content ?? '',
    keys: (entry?.keys ?? []).join('\n'),
    secondaryKeys: (entry?.secondaryKeys ?? []).join('\n'),
  };
}

function splitDraftList(value: string) {
  return value
    .split(/\r?\n|,/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function draftFromRegexRule(rule?: LegacyRegexProfileItem['rules'][number]): RegexRuleDraft {
  return {
    scriptName: rule?.scriptName ?? '',
    findRegex: rule?.findRegex ?? '',
    replaceString: rule?.replaceString ?? '',
    flags: rule?.flags ?? 'gm',
    stage: rule?.stage ?? 'render',
    order: String(rule?.order ?? 0),
    enabled: rule?.enabled ?? true,
  };
}

function formatPresetParams(preset?: LegacyPresetItem) {
  return JSON.stringify(preset?.params ?? {}, null, 2);
}

const agentSteps = [
  { label: '分析查询内容', state: '完成' },
  { label: '检索相关知识库', state: '执行中' },
  { label: '整理场景信息', state: '等待' },
  { label: '生成回复', state: '等待' },
];

const quickAgents = [
  { label: '知识检索', icon: Search },
  { label: '角色分析', icon: UserRound },
  { label: '生成图片', icon: Image },
  { label: '剧情推进', icon: Dices },
  { label: '规则查询', icon: BookOpen },
  { label: '自定义', icon: Wand2 },
];

const commandSuggestions = [
  '/agent knowledge 查找星辉图书馆的隐藏房间',
  '/agent image 生成艾琳娜站在星象仪前的立绘',
  '/agent gm 推进一次低风险探索事件',
];

function lastAssistantText(messages: ChatMessage[], streamingText: string) {
  if (streamingText) return streamingText;
  const assistant = [...messages].reverse().find((message) => message.role !== 'user');
  return assistant?.content ?? '这本《星辰的低语》记载着远古时期星象仪的秘密，或许对你的旅程有所帮助。';
}

function buildImagePrompt(text: string) {
  const compact = text.replace(/\s+/g, ' ').slice(0, 120);
  return `ancient magical library, silver-haired astrologer mage holding an opened grimoire, glowing astrolabe, warm candlelight, deep navy robe with gold embroidery, cinematic anime RPG key art, detailed background, soft volumetric light, ${compact}`;
}

function readFileAsText(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('failed to read file'));
    reader.readAsText(file);
  });
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function App() {
  const [session, setSession] = useState<TavernSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<TavernEvent[]>([]);
  const [compiledPrompt, setCompiledPrompt] = useState<CompiledPrompt | null>(null);
  const [greetings, setGreetings] = useState<string[]>([]);
  const [selectedGreetingIndex, setSelectedGreetingIndex] = useState(-1);
  const [greetingError, setGreetingError] = useState('');
  const [activatedLore, setActivatedLore] = useState<ActivatedLoreItem[]>([]);
  const [regexTraces, setRegexTraces] = useState<RegexTraceItem[]>([]);
  const [mvuChanges, setMvuChanges] = useState<MvuChangeItem[]>([]);
  const [variablesText, setVariablesText] = useState('{}');
  const [variablesError, setVariablesError] = useState('');
  const [memoryFile, setMemoryFile] = useState<MemoryFile>('project.md');
  const [memoryText, setMemoryText] = useState('');
  const [memoryError, setMemoryError] = useState('');
  const [memoryPolicy, setMemoryPolicy] = useState<MemoryPolicy>({
    tavernMemoryEnabled: true,
    ohMyPiMemoryEnabled: false,
    allowRpMemoryToOhMyPi: false,
    retainUserPreferencesToOhMyPi: false,
  });
  const [memoryPolicyError, setMemoryPolicyError] = useState('');
  const [worldbookAssets, setWorldbookAssets] = useState<SessionWorldbooksPayload['worldbooks']>([]);
  const [worldbookPreviewInput, setWorldbookPreviewInput] = useState('输入角色、地点或事件关键词，预览会触发哪些世界书条目。');
  const [worldbookPreviewLore, setWorldbookPreviewLore] = useState<ActivatedLoreItem[]>([]);
  const [worldbookPreviewError, setWorldbookPreviewError] = useState('');
  const [regexPreviewInput, setRegexPreviewInput] = useState('hello <thinking>secret</thinking>');
  const [regexPreviewOutput, setRegexPreviewOutput] = useState('');
  const [regexPreviewError, setRegexPreviewError] = useState('');
  const [draft, setDraft] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [activeMode, setActiveMode] = useState('story');
  const [mainMode, setMainMode] = useState<'game' | 'rp'>('game');
  const [selectedCommand, setSelectedCommand] = useState(commandSuggestions[0]);
  const [legacyCharacters, setLegacyCharacters] = useState<LegacyCharacterItem[]>([]);
  const [legacyPresets, setLegacyPresets] = useState<LegacyPresetItem[]>([]);
  const [legacyRegexProfiles, setLegacyRegexProfiles] = useState<LegacyRegexProfileItem[]>([]);
  const [presetParamsText, setPresetParamsText] = useState('{}');
  const [presetParamsError, setPresetParamsError] = useState('');
  const [characterDraft, setCharacterDraft] = useState<CharacterDraft>(emptyCharacterDraft);
  const [characterEditorOpen, setCharacterEditorOpen] = useState(false);
  const [characterEditorError, setCharacterEditorError] = useState('');
  const [characterImportError, setCharacterImportError] = useState('');
  const [selectedCharacterId, setSelectedCharacterId] = useState('demo-character');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [selectedRegexProfileId, setSelectedRegexProfileId] = useState('');
  const [selectedHistoryId, setSelectedHistoryId] = useState('');
  const [sessionHistory, setSessionHistory] = useState<SessionHistoryItem[]>([]);
  const [presetCount, setPresetCount] = useState(0);
  const [regexCount, setRegexCount] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    void bootstrap();
    return () => {
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
  }, []);

  const status = useMemo(() => session?.state ?? 'idle', [session]);
  const assistantText = useMemo(() => lastAssistantText(messages, streamingText), [messages, streamingText]);
  const imagePrompt = useMemo(() => buildImagePrompt(assistantText), [assistantText]);
  const recentEvents = useMemo(() => events.slice(-5).reverse(), [events]);
  const isRunning = status === 'running' || streamingText.length > 0;

  async function bootstrap() {
    const defaults = await loadLegacyResources();
    await refreshMemoryPolicy();
    await createSession(selectedCharacterId, defaults.presetId, defaults.regexProfileId);
  }

  async function loadLegacyResources() {
    const [charactersPayload, presetsPayload, regexPayload] = await Promise.all([
      fetch('/api/characters').then((response) => response.json()),
      fetch('/api/presets').then((response) => response.json()),
      fetch('/api/regex').then((response) => response.json()),
    ]);
    const loadedCharacters = (charactersPayload.characters ?? []) as LegacyCharacterItem[];
    setLegacyCharacters(loadedCharacters);
    setCharacterDraft(draftFromCharacter(loadedCharacters.find((character) => character.id === selectedCharacterId)));
    const presets = (presetsPayload.presets ?? []) as LegacyPresetItem[];
    const defaultPresetId = presets[0]?.id ?? '';
    setLegacyPresets(presets);
    setSelectedPresetId(defaultPresetId);
    setPresetParamsText(formatPresetParams(presets[0]));
    setPresetParamsError('');
    setPresetCount(presets.length);
    const regexProfiles = (regexPayload.profiles ?? []) as LegacyRegexProfileItem[];
    const defaultRegexProfileId = regexProfiles[0]?.id ?? '';
    setLegacyRegexProfiles(regexProfiles);
    setSelectedRegexProfileId(defaultRegexProfileId);
    setRegexCount(regexProfiles.length);
    await refreshSessionHistory();
    return { presetId: defaultPresetId, regexProfileId: defaultRegexProfileId };
  }

  async function createSession(characterId = selectedCharacterId, presetId = selectedPresetId, regexProfileId = selectedRegexProfileId) {
    const response = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterId, presetId: presetId || undefined, regexProfileId: regexProfileId || undefined }),
    });
    const payload = (await response.json()) as SessionPayload;
    setSession(payload.session);
    setSelectedCharacterId(payload.session.characterId);
    setSelectedPresetId(payload.session.presetId ?? '');
    setSelectedRegexProfileId(payload.session.regexProfileId ?? '');
    setMessages(payload.messages ?? []);
    setEvents(payload.events ?? []);
    setCompiledPrompt(null);
    setGreetings([]);
    setSelectedGreetingIndex(-1);
    setGreetingError('');
    setActivatedLore([]);
    setRegexTraces([]);
    setMvuChanges([]);
    setVariablesText('{}');
    setVariablesError('');
    setMemoryText('');
    setMemoryError('');
    setWorldbookAssets([]);
    setWorldbookPreviewLore([]);
    setWorldbookPreviewError('');
    setRegexPreviewOutput('');
    setRegexPreviewError('');
    setSelectedHistoryId(payload.session.id);
    await refreshContext(payload.session.id);
    await refreshGreetings(payload.session.id);
    await refreshVariables(payload.session.id);
    await refreshMemory(payload.session.id, memoryFile);
    await refreshWorldbooks(payload.session.id);
    await refreshSessionHistory();
    connectEvents(payload.session.id);
  }

  function switchCharacter(characterId: string) {
    setSelectedCharacterId(characterId);
    setCharacterDraft(draftFromCharacter(legacyCharacters.find((character) => character.id === characterId)));
    setCharacterEditorError('');
    void createSession(characterId, selectedPresetId, selectedRegexProfileId);
  }

  function switchPreset(presetId: string) {
    setSelectedPresetId(presetId);
    setPresetParamsText(formatPresetParams(legacyPresets.find((preset) => preset.id === presetId)));
    setPresetParamsError('');
    void createSession(selectedCharacterId, presetId, selectedRegexProfileId);
  }

  function switchRegexProfile(regexProfileId: string) {
    setSelectedRegexProfileId(regexProfileId);
    void createSession(selectedCharacterId, selectedPresetId, regexProfileId);
  }

  async function refreshSessionHistory() {
    const response = await fetch('/api/sessions');
    const payload = await response.json() as { ok: boolean; sessions?: SessionHistoryItem[] };
    setSessionHistory(payload.sessions ?? []);
  }

  function connectEvents(sessionId: string) {
    wsRef.current?.close();
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${location.host}/api/sessions/${sessionId}/events`);
    ws.onmessage = (message) => {
      const event = JSON.parse(message.data) as TavernEvent;
      setEvents((current) => [...current.slice(-99), event]);
      if (event.type === 'agent_start') {
        setStreamingText('');
      }
      if (event.type === 'message_delta') {
        setStreamingText((current) => current + event.delta);
      }
      if (event.type === 'worldbook_activated') {
        setActivatedLore((event.entries ?? []) as ActivatedLoreItem[]);
      }
      if (event.type === 'regex_applied') {
        setRegexTraces((current) => [
          ...current.slice(-11),
          {
            stage: event.stage,
            ruleName: event.ruleName,
            beforeHash: event.beforeHash,
            afterHash: event.afterHash,
            skipped: event.skipped,
            reason: event.reason,
          },
        ]);
      }
      if (event.type === 'mvu_updated') {
        setMvuChanges((event.changes ?? []) as MvuChangeItem[]);
        void refreshVariables(sessionId);
      }
      if (event.type === 'memory_updated') {
        void refreshMemory(sessionId, memoryFile);
      }
      if (event.type === 'agent_done') {
        setStreamingText('');
        void refreshSession(sessionId);
      }
    };
    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      window.setTimeout(() => {
        if (wsRef.current === ws) connectEvents(sessionId);
      }, 750);
    };
    wsRef.current = ws;
  }

  async function refreshSession(sessionId: string) {
    const response = await fetch(`/api/sessions/${sessionId}`);
    const payload = (await response.json()) as SessionPayload;
    setSession(payload.session);
    setSelectedCharacterId(payload.session.characterId);
    setSelectedPresetId(payload.session.presetId ?? '');
    setSelectedRegexProfileId(payload.session.regexProfileId ?? '');
    setMessages(payload.messages ?? []);
    setEvents(payload.events ?? []);
    setSelectedHistoryId(sessionId);
    await refreshContext(sessionId);
    await refreshGreetings(sessionId);
    await refreshVariables(sessionId);
    await refreshMemory(sessionId, memoryFile);
    await refreshWorldbooks(sessionId);
    await refreshSessionHistory();
  }

  async function refreshContext(sessionId: string) {
    const response = await fetch(`/api/sessions/${sessionId}/context`);
    const payload = (await response.json()) as ContextPayload;
    setCompiledPrompt(payload.compiled ?? null);
    setActivatedLore(payload.activatedLore ?? []);
  }

  async function refreshVariables(sessionId: string) {
    const response = await fetch(`/api/sessions/${sessionId}/variables`);
    const payload = (await response.json()) as VariablesPayload;
    if (!payload.ok) {
      setVariablesError(payload.error ?? '变量读取失败');
      return;
    }
    setVariablesText(JSON.stringify(payload.variables ?? {}, null, 2));
    setVariablesError('');
  }

  async function refreshMemory(sessionId: string, file = memoryFile) {
    const response = await fetch(`/api/sessions/${sessionId}/memory/${encodeURIComponent(file)}`);
    const payload = (await response.json()) as MemoryPayload;
    if (!payload.ok) {
      setMemoryError(payload.error ?? '记忆读取失败');
      return;
    }
    setMemoryText(payload.content ?? '');
    setMemoryError('');
  }

  async function refreshGreetings(sessionId: string) {
    const response = await fetch(`/api/sessions/${sessionId}/greetings`);
    const payload = (await response.json()) as GreetingsPayload;
    if (!payload.ok) {
      setGreetingError(payload.error ?? '开场白读取失败');
      return;
    }
    setGreetings(payload.greetings ?? []);
    setSelectedGreetingIndex(payload.selectedIndex ?? -1);
    setGreetingError('');
  }

  async function applyGreeting(index: number) {
    if (!session) return;
    const response = await fetch(`/api/sessions/${session.id}/greeting`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index }),
    });
    const payload = (await response.json()) as GreetingsPayload;
    if (!payload.ok) {
      setGreetingError(payload.error ?? '开场白切换失败');
      return;
    }
    if (payload.session) setSession(payload.session);
    setMessages(payload.messages ?? []);
    setGreetings(payload.greetings ?? greetings);
    setSelectedGreetingIndex(payload.selectedIndex ?? index);
    setGreetingError('');
    await refreshSessionHistory();
  }

  async function switchMemoryFile(file: MemoryFile) {
    setMemoryFile(file);
    if (session) {
      await refreshMemory(session.id, file);
    }
  }

  async function refreshWorldbooks(sessionId: string) {
    const response = await fetch(`/api/sessions/${sessionId}/worldbooks`);
    const payload = (await response.json()) as SessionWorldbooksPayload;
    setWorldbookAssets(payload.worldbooks ?? []);
  }

  async function previewWorldbooks() {
    if (!session) {
      setWorldbookPreviewError('请先创建或载入会话');
      return;
    }
    const response = await fetch(`/api/sessions/${session.id}/worldbooks/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: worldbookPreviewInput, limit: 6 }),
    });
    const payload = (await response.json()) as WorldbookPreviewPayload;
    if (!payload.ok) {
      setWorldbookPreviewError(payload.error ?? '世界书预览失败');
      return;
    }
    setWorldbookPreviewLore(payload.activatedLore ?? []);
    setWorldbookPreviewError('');
  }

  async function loadSession(sessionId: string) {
    wsRef.current?.close();
    await refreshSession(sessionId);
    connectEvents(sessionId);
  }

  async function sendMessage(content = draft) {
    if (!session || !content.trim()) return;
    const nextContent = content.trim();
    setDraft('');
    setMessages((current) => [
      ...current,
      { id: `local_${Date.now()}`, role: 'user', content: nextContent, createdAt: new Date().toISOString() },
    ]);
    const response = await fetch(`/api/sessions/${session.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: nextContent }),
    });
    const payload = (await response.json()) as SessionPayload;
    setSession(payload.session);
    setCompiledPrompt(payload.compiled ?? compiledPrompt);
    setActivatedLore(payload.activatedLore ?? activatedLore);
    await refreshSessionHistory();
    void pollSessionUntilComplete(session.id);
  }

  async function pollSessionUntilComplete(sessionId: string) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      const response = await fetch(`/api/sessions/${sessionId}`);
      if (!response.ok) return;
      const payload = (await response.json()) as SessionPayload;
      if (payload.session?.state === 'running') continue;
      if (payload.session) setSession(payload.session);
      if (payload.messages) setMessages(payload.messages);
      setStreamingText('');
      await refreshSessionHistory();
      return;
    }
  }

  async function runSessionAction(action: 'reroll' | 'rollback' | 'continue') {
    if (!session) return;
    if (action === 'continue') {
      setStreamingText('');
    }
    const response = await fetch(`/api/sessions/${session.id}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: action === 'continue' ? JSON.stringify({}) : undefined,
    });
    const payload = (await response.json()) as SessionPayload;
    if (!payload.ok) return;
    setSession(payload.session);
    if (payload.messages) setMessages(payload.messages);
    setCompiledPrompt(payload.compiled ?? compiledPrompt);
    setActivatedLore(payload.activatedLore ?? activatedLore);
    await refreshSessionHistory();
  }

  async function saveVariables() {
    if (!session) return;
    try {
      const variables = JSON.parse(variablesText) as unknown;
      if (!variables || typeof variables !== 'object' || Array.isArray(variables)) {
        setVariablesError('变量必须是 JSON object');
        return;
      }
      const response = await fetch(`/api/sessions/${session.id}/variables`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variables }),
      });
      const payload = (await response.json()) as VariablesPayload;
      if (!payload.ok) {
        setVariablesError(payload.error ?? '变量保存失败');
        return;
      }
      setVariablesText(JSON.stringify(payload.variables ?? variables, null, 2));
      setVariablesError('');
    } catch (error) {
      setVariablesError(error instanceof Error ? error.message : 'JSON 解析失败');
    }
  }

  async function saveMemory() {
    if (!session) return;
    const response = await fetch(`/api/sessions/${session.id}/memory/${encodeURIComponent(memoryFile)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: memoryText }),
    });
    const payload = (await response.json()) as MemoryPayload;
    if (!payload.ok) {
      setMemoryError(payload.error ?? '记忆保存失败');
      return;
    }
    setMemoryText(payload.content ?? memoryText);
    setMemoryError('');
  }

  async function refreshMemoryPolicy() {
    const response = await fetch('/api/settings/memory-policy');
    const payload = (await response.json()) as MemoryPolicyPayload;
    if (!payload.ok || !payload.policy) {
      setMemoryPolicyError(payload.error ?? '记忆策略读取失败');
      return;
    }
    setMemoryPolicy(payload.policy);
    setMemoryPolicyError('');
  }

  async function saveMemoryPolicy(patch: Partial<MemoryPolicy>) {
    const nextPolicy = { ...memoryPolicy, ...patch };
    const response = await fetch('/api/settings/memory-policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ policy: nextPolicy }),
    });
    const payload = (await response.json()) as MemoryPolicyPayload;
    if (!payload.ok || !payload.policy) {
      setMemoryPolicyError(payload.error ?? '记忆策略保存失败');
      return;
    }
    setMemoryPolicy(payload.policy);
    setMemoryPolicyError('');
  }

  async function previewRegex() {
    if (!selectedRegexProfileId) {
      setRegexPreviewError('请先选择正则 profile');
      return;
    }
    const response = await fetch(`/api/regex/${encodeURIComponent(selectedRegexProfileId)}/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: regexPreviewInput, stage: 'render' }),
    });
    const payload = (await response.json()) as RegexPreviewPayload;
    if (!payload.ok) {
      setRegexPreviewError(payload.error ?? '正则预览失败');
      return;
    }
    setRegexPreviewOutput(payload.output ?? '');
    setRegexPreviewError('');
  }

  async function togglePresetEntry(presetId: string, entryId: string, enabled: boolean) {
    const response = await fetch(`/api/presets/${encodeURIComponent(presetId)}/entries/${encodeURIComponent(entryId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const payload = (await response.json()) as { ok: boolean; preset?: Preset };
    if (!payload.ok || !payload.preset) return;
    setLegacyPresets((current) =>
      current.map((preset) =>
        preset.id === presetId
          ? { id: payload.preset!.id, name: payload.preset!.name, entries: payload.preset!.entries, params: payload.preset!.params }
          : preset,
      ),
    );
    if (selectedPresetId === presetId) {
      setPresetParamsText(formatPresetParams(payload.preset));
    }
    if (session?.presetId === presetId) {
      await refreshContext(session.id);
    }
  }

  async function savePresetParams() {
    const preset = legacyPresets.find((item) => item.id === selectedPresetId);
    if (!preset) {
      setPresetParamsError('请先选择一个预设。');
      return;
    }
    let params: Preset['params'];
    try {
      const parsed = JSON.parse(presetParamsText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setPresetParamsError('采样参数必须是 JSON 对象。');
        return;
      }
      params = parsed as Preset['params'];
    } catch {
      setPresetParamsError('采样参数 JSON 格式无效。');
      return;
    }

    const nextPreset: Preset = { ...preset, params };
    const response = await fetch(`/api/presets/${encodeURIComponent(preset.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preset: nextPreset }),
    });
    const payload = (await response.json()) as { ok: boolean; preset?: Preset; error?: string };
    if (!payload.ok || !payload.preset) {
      setPresetParamsError(payload.error ?? '预设参数保存失败。');
      return;
    }
    setLegacyPresets((current) =>
      current.map((item) =>
        item.id === payload.preset!.id
          ? { id: payload.preset!.id, name: payload.preset!.name, entries: payload.preset!.entries, params: payload.preset!.params }
          : item,
      ),
    );
    setPresetParamsText(formatPresetParams(payload.preset));
    setPresetParamsError('');
    if (session?.presetId === payload.preset.id) {
      await refreshContext(session.id);
    }
  }

  async function toggleRegexRule(profileId: string, ruleId: string, enabled: boolean) {
    const response = await fetch(`/api/regex/${encodeURIComponent(profileId)}/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const payload = (await response.json()) as { ok: boolean; profile?: LegacyRegexProfileItem };
    if (!payload.ok || !payload.profile) return;
    setLegacyRegexProfiles((current) =>
      current.map((profile) => (profile.id === profileId ? payload.profile! : profile)),
    );
    if (session?.regexProfileId === profileId) {
      await refreshContext(session.id);
    }
  }

  async function saveRegexRule(profileId: string, ruleId: string, draft: RegexRuleDraft) {
    const response = await fetch(`/api/regex/${encodeURIComponent(profileId)}/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scriptName: draft.scriptName,
        findRegex: draft.findRegex,
        replaceString: draft.replaceString,
        flags: draft.flags,
        stage: draft.stage,
        order: Number(draft.order),
        enabled: draft.enabled,
      }),
    });
    const payload = (await response.json()) as { ok: boolean; profile?: LegacyRegexProfileItem };
    if (!payload.ok || !payload.profile) return;
    setLegacyRegexProfiles((current) =>
      current.map((profile) => (profile.id === profileId ? payload.profile! : profile)),
    );
    if (session?.regexProfileId === profileId) {
      await refreshContext(session.id);
    }
  }

  async function toggleWorldbookEntry(bookId: string, uid: string | number, disabled: boolean) {
    if (!session) return;
    const response = await fetch(`/api/sessions/${session.id}/worldbooks/${encodeURIComponent(bookId)}/entries/${encodeURIComponent(String(uid))}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ disable: disabled }),
    });
    const payload = (await response.json()) as WorldbookPreviewPayload;
    if (!payload.ok) return;
    setWorldbookAssets(payload.worldbooks ?? []);
    setActivatedLore(payload.activatedLore ?? []);
    await refreshContext(session.id);
  }

  async function saveWorldbookEntry(bookId: string, uid: string | number, draft: WorldbookEntryDraft) {
    if (!session) return;
    const response = await fetch(`/api/sessions/${session.id}/worldbooks/${encodeURIComponent(bookId)}/entries/${encodeURIComponent(String(uid))}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: draft.content,
        key: splitDraftList(draft.keys),
        keysecondary: splitDraftList(draft.secondaryKeys),
      }),
    });
    const payload = (await response.json()) as WorldbookPreviewPayload;
    if (!payload.ok) return;
    setWorldbookAssets(payload.worldbooks ?? []);
    setActivatedLore(payload.activatedLore ?? []);
    await refreshContext(session.id);
  }

  async function saveCharacter() {
    const base = legacyCharacters.find((character) => character.id === selectedCharacterId);
    if (!base) {
      setCharacterEditorError('Demo Character 暂不可编辑；请选择从 AIRP/本地 data 读取的角色卡。');
      return;
    }
    setCharacterEditorError('');
    const response = await fetch(`/api/characters/${encodeURIComponent(base.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character: characterFromDraft(base, characterDraft) }),
    });
    const payload = (await response.json()) as { ok: boolean; character?: TavernCharacterCard; error?: string };
    if (!payload.ok || !payload.character) {
      setCharacterEditorError(payload.error ?? '角色卡保存失败');
      return;
    }
    const saved: LegacyCharacterItem = {
      id: payload.character.id,
      spec: payload.character.spec,
      data: payload.character.data,
      assets: payload.character.assets,
      source: 'data',
      sourceFile: `data/characters/${payload.character.id}.json`,
    };
    setLegacyCharacters((current) => current.map((character) => (character.id === saved.id ? saved : character)));
    setCharacterDraft(draftFromCharacter(saved));
    if (session?.characterId === saved.id) {
      await refreshGreetings(session.id);
      await refreshContext(session.id);
    }
  }

  async function importCharacterFile(file: File) {
    setCharacterImportError('');
    const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
    const body = isPng
      ? { filename: file.name, pngBase64: await readFileAsDataUrl(file) }
      : { filename: file.name, text: await readFileAsText(file) };
    const response = await fetch('/api/characters/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as { ok: boolean; character?: TavernCharacterCard; error?: string };
    if (!payload.ok || !payload.character) {
      setCharacterImportError(payload.error ?? '角色卡导入失败。');
      return;
    }
    const imported: LegacyCharacterItem = {
      id: payload.character.id,
      spec: payload.character.spec,
      data: payload.character.data,
      assets: payload.character.assets,
      source: 'data',
      sourceFile: `data/characters/${payload.character.id}.json`,
    };
    setLegacyCharacters((current) => [imported, ...current.filter((character) => character.id !== imported.id)]);
    setSelectedCharacterId(imported.id);
    setCharacterDraft(draftFromCharacter(imported));
    setCharacterEditorOpen(true);
    void createSession(imported.id, selectedPresetId, selectedRegexProfileId);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function insertCommand(command: string) {
    setSelectedCommand(command);
    setDraft(command);
  }

  return (
    <main className="tavern-shell">
      <header className="music-bar" aria-label="顶部播放栏">
        <div className="brand-mark">
          <span className="brand-orb"><Sparkles size={16} /></span>
          <strong>墨天</strong>
          <span>MoTian</span>
        </div>

        <div className="main-mode-tabs" aria-label="主界面模式">
          <button type="button" className={mainMode === 'game' ? 'active' : ''} onClick={() => setMainMode('game')}>
            <Gamepad2 size={16} />
            GAME
          </button>
          <button type="button" className={mainMode === 'rp' ? 'active' : ''} onClick={() => setMainMode('rp')}>
            <MessageCircle size={16} />
            RP
          </button>
        </div>

        <div className="player-card">
          <AudioLines size={17} />
          <div className="track-copy">
            <strong>Enhanced Library</strong>
            <span>Adrian von Ziegler</span>
          </div>
          <button type="button" className="icon-button" aria-label="上一首"><Play size={15} /></button>
          <button type="button" className="transport active" aria-label="暂停"><Pause size={16} fill="currentColor" /></button>
          <button type="button" className="icon-button" aria-label="下一首"><Play size={15} /></button>
          <div className="track-line"><span /></div>
          <time>01:42 / 03:28</time>
        </div>

        <nav className="top-actions" aria-label="全局操作">
          <div className="legacy-resource-pill">
            <span>角色 {legacyCharacters.length}</span>
            <span>预设 {presetCount}</span>
            <span>正则 {regexCount}</span>
          </div>
          <select className="character-select preset-select" value={selectedPresetId} onChange={(event) => switchPreset(event.target.value)}>
            <option value="">不使用预设</option>
            {legacyPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>{preset.name}</option>
            ))}
          </select>
          <select className="character-select preset-select" value={selectedRegexProfileId} onChange={(event) => switchRegexProfile(event.target.value)}>
            <option value="">不使用正则</option>
            {legacyRegexProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>{profile.name}</option>
            ))}
          </select>
          <select className="character-select" value={selectedCharacterId} onChange={(event) => switchCharacter(event.target.value)}>
            <option value="demo-character">Demo Character</option>
            {legacyCharacters.map((character) => (
              <option key={character.id} value={character.id}>
                {character.data.name || character.id}
              </option>
            ))}
          </select>
          <Search size={19} />
          <UserRound size={19} />
          <Settings size={19} />
          <button type="button" className="player-menu">
            <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=Player&backgroundColor=3d2238&radius=50" alt="Player avatar" />
            Player
            <ChevronDown size={16} />
          </button>
        </nav>
      </header>

      {mainMode === 'game' ? (
      <div className="app-grid">
        <aside className="left-rail" aria-label="游戏与角色侧栏">
          <Panel title="游戏模式" icon={<Gamepad2 size={14} />}>
            <div className="mode-list">
              {gameModes.map((mode) => {
                const Icon = mode.icon;
                return (
                  <button
                    type="button"
                    key={mode.id}
                    className={`mode-row ${activeMode === mode.id ? 'selected' : ''}`}
                    onClick={() => setActiveMode(mode.id)}
                  >
                    <Icon size={21} />
                    <span>
                      <strong>{mode.label}</strong>
                      <small>{mode.description}</small>
                    </span>
                    {activeMode === mode.id && <X size={14} />}
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="角色卡选择" icon={<Sparkles size={14} />}>
            <div className="character-list">
              {characters.map((character) => (
                <button type="button" className={`character-row ${character.active ? 'selected' : ''}`} key={character.name}>
                  <img src={character.image} alt={`${character.name} avatar`} />
                  <span>
                    <strong>{character.name} · {character.title}</strong>
                    <small>{character.level}</small>
                  </span>
                  {character.active && <X size={14} />}
                </button>
              ))}
              <button type="button" className="ghost-button"><Plus size={16} /> 创建新角色</button>
            </div>
          </Panel>

          <Panel title="聊天历史" icon={<MessageCircle size={14} />}>
            <div className="history-list">
              {chatHistory.map((item) => (
                <button type="button" className="history-row" key={item.title}>
                  <ScrollText size={15} />
                  <span>{item.title}</span>
                  <time>{item.time}</time>
                </button>
              ))}
            </div>
            <button type="button" className="wide-button">查看全部历史</button>
          </Panel>
        </aside>

        <section className="stage-shell" aria-label="游戏主界面">
          <div className="stage-scene">
            <div className="scene-backdrop" />
            <div className="scene-vignette" />

            <div className="scene-title">
              <MapPin size={25} />
              <div>
                <h1>星辉图书馆</h1>
                <span>探索度: 65%</span>
              </div>
            </div>

            <div className="portrait-figure" aria-hidden="true">
              <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=ElenaStarweaver&backgroundColor=transparent&radius=20" alt="" />
            </div>

            <div className="map-panel glass-panel">
              <div className="panel-heading">
                <span>星图路径</span>
                <Crosshair size={16} />
              </div>
              <div className="node-map">
                <span className="node node-a" />
                <span className="node node-b" />
                <span className="node node-c active" />
                <span className="node node-d" />
                <span className="node node-e" />
                <svg viewBox="0 0 260 130" aria-hidden="true">
                  <path d="M42 86 C78 46, 101 49, 128 68 S184 98, 216 56" />
                  <path d="M84 42 C111 28, 136 35, 161 53" />
                </svg>
              </div>
            </div>

            <div className="stats-panel glass-panel">
              <div className="panel-heading">
                <span>角色状态</span>
                <Shield size={15} />
              </div>
              <Meter label="生命值" value="856/1024" width="82%" tone="rose" />
              <Meter label="魔法值" value="672/856" width="76%" tone="blue" />
              <Meter label="经验值" value="2356/4800" width="47%" tone="violet" />
            </div>

            <div className="attributes-panel glass-panel">
              <div className="panel-heading">
                <span>基础属性</span>
                <Gem size={15} />
              </div>
              {[
                ['力量', '18'],
                ['敏捷', '22'],
                ['智力', '28'],
                ['体质', '24'],
                ['魅力', '20'],
              ].map(([label, value]) => (
                <div className="stat-line" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>

            <div className="scene-info glass-panel">
              <div className="panel-heading">
                <span>场景信息</span>
                <CircleDot size={15} />
              </div>
              <h2>星辉图书馆</h2>
              <p>一座古老而神秘的图书馆，收藏着来自各个时代的珍贵典籍。</p>
              <div className="effect-list">
                <span>知识的氛围 <strong>+10%</strong></span>
                <span>魔法共鸣 <strong>+15%</strong></span>
              </div>
              <div className="zone-list">
                <span>主图书馆</span>
                <span>禁书区</span>
                <span>星象观测室</span>
                <span>古籍修复室</span>
              </div>
            </div>

            <div className="quest-panel glass-panel">
              <div className="panel-heading">
                <span>任务追踪</span>
                <Archive size={15} />
              </div>
              <strong>主线任务</strong>
              <p>寻找失落的星象仪</p>
              <small>在图书馆深处寻找线索</small>
              <strong>支线任务</strong>
              <p>帮助图书管理员整理古籍</p>
              <small>收集稀有魔法材料 (3/5)</small>
            </div>

            <div className="speech-bubble glass-panel">
              <strong>艾琳娜</strong>
              <p>欢迎来到星辉图书馆，旅人。这里收藏着无数的知识与秘密。</p>
            </div>

            <div className="dialogue-card glass-panel">
              <div className="dialogue-speaker">
                <img src={characters[0].image} alt="艾琳娜 avatar" />
                <div>
                  <strong>艾琳娜</strong>
                  <p>{assistantText}</p>
                </div>
              </div>
              <div className="choice-list">
                <button type="button">1. 谢谢你的帮助，这本书看起来很重要。</button>
                <button type="button">2. 你能告诉我更多关于星象仪的事吗?</button>
                <button type="button">3. 图书馆里有什么危险需要注意的吗?</button>
              </div>
            </div>

            <form className="game-composer glass-panel" onSubmit={handleSubmit}>
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="输入你的回应，或直接输入 /agent 调用智能体..."
              />
              <button type="submit" disabled={!draft.trim() || !session}>
                <Send size={18} />
                发送
              </button>
              <div className="composer-tools">
                <button type="button"><MessageCircle size={16} /> 表情</button>
                <button type="button"><Gem size={16} /> 物品</button>
                <button type="button"><Swords size={16} /> 技能</button>
                <button type="button"><Archive size={16} /> 存档</button>
                <button type="button"><Map size={16} /> 地图</button>
                <label className="toggle-line">
                  <input type="checkbox" defaultChecked />
                  <span />
                  自动播放
                </label>
              </div>
            </form>
          </div>
        </section>

        <aside className="right-rail" aria-label="设置和 Agent 执行栏">
          <Panel title="设置信息" icon={<Settings size={14} />}>
            <div className="settings-list">
              <SliderLine label="背景音乐" value="70%" width="70%" />
              <SliderLine label="音效" value="80%" width="80%" />
              <SliderLine label="语音音量" value="90%" width="90%" />
            </div>
            <div className="segmented">
              <span>文字速度</span>
              <button type="button">慢</button>
              <button type="button" className="active">正常</button>
              <button type="button">快</button>
            </div>
            <div className="theme-dots" aria-label="主题设置">
              <span className="dot pink" />
              <span className="dot dark" />
              <span className="dot blue" />
              <span className="dot cyan" />
            </div>
          </Panel>

          <Panel title="Agent 执行面板" icon={<Bot size={14} />} className={isRunning ? 'agent-panel running' : 'agent-panel'}>
            <div className="agent-status">
              <span>当前执行: 图书馆知识检索</span>
              <strong>{isRunning ? '执行中' : status}</strong>
            </div>
            <div className="agent-progress"><span style={{ width: isRunning ? '85%' : '38%' }} /></div>
            <div className="agent-steps">
              {agentSteps.map((step) => (
                <div className={`agent-step ${step.state === '完成' ? 'done' : step.state === '执行中' && isRunning ? 'active' : ''}`} key={step.label}>
                  <span>{step.label}</span>
                  <strong>{step.state === '执行中' && !isRunning ? '等待' : step.state}</strong>
                </div>
              ))}
            </div>
            <div className="agent-actions">
              <button type="button"><Pause size={15} /> 暂停</button>
              <button type="button"><X size={15} /> 取消</button>
            </div>
          </Panel>

          <Panel title="快速调用 Agent" icon={<Sparkles size={14} />}>
            <div className="quick-agent-grid">
              {quickAgents.map((agent) => {
                const Icon = agent.icon;
                return (
                  <button type="button" key={agent.label} onClick={() => insertCommand(`/agent ${agent.label} `)}>
                    <Icon size={15} />
                    {agent.label}
                  </button>
                );
              })}
            </div>
            <div className="command-palette">
              <label htmlFor="agent-command">直接调用</label>
              <select id="agent-command" value={selectedCommand} onChange={(event) => insertCommand(event.target.value)}>
                {commandSuggestions.map((command) => (
                  <option key={command} value={command}>{command}</option>
                ))}
              </select>
            </div>
          </Panel>

          <Panel title="生成图片提示词" icon={<Image size={14} />}>
            <textarea className="prompt-box" readOnly value={imagePrompt} />
            <button type="button" className="generate-button" onClick={() => insertCommand(`/agent image ${imagePrompt}`)}>
              <Wand2 size={16} />
              生成提示词
            </button>
          </Panel>

          <Panel title="事件流" icon={<Radio size={14} />} className="event-compact">
            {recentEvents.length ? (
              recentEvents.map((event, index) => (
                <code key={`${event.type}_${index}`}>{event.type}</code>
              ))
            ) : (
              <p>等待 Agent 事件</p>
            )}
          </Panel>
        </aside>
      </div>
      ) : (
        <RpWorkspace
          status={status}
          session={session}
          messages={messages}
          events={events}
          compiledPrompt={compiledPrompt}
          greetings={greetings}
          selectedGreetingIndex={selectedGreetingIndex}
          greetingError={greetingError}
          activatedLore={activatedLore}
          draft={draft}
          streamingText={streamingText}
          setDraft={setDraft}
          sendMessage={sendMessage}
          runSessionAction={runSessionAction}
          applyGreeting={applyGreeting}
          legacyCharacters={legacyCharacters}
          legacyPresets={legacyPresets}
          legacyRegexProfiles={legacyRegexProfiles}
          presetParamsText={presetParamsText}
          presetParamsError={presetParamsError}
          setPresetParamsText={setPresetParamsText}
          savePresetParams={savePresetParams}
          selectedCharacterId={selectedCharacterId}
          selectedPresetId={selectedPresetId}
          selectedRegexProfileId={selectedRegexProfileId}
          selectedHistoryId={selectedHistoryId}
          sessionHistory={sessionHistory}
          switchCharacter={switchCharacter}
          characterDraft={characterDraft}
          characterEditorOpen={characterEditorOpen}
          characterEditorError={characterEditorError}
          characterImportError={characterImportError}
          setCharacterDraft={setCharacterDraft}
          setCharacterEditorOpen={setCharacterEditorOpen}
          saveCharacter={saveCharacter}
          importCharacterFile={importCharacterFile}
          switchPreset={switchPreset}
          switchRegexProfile={switchRegexProfile}
          togglePresetEntry={togglePresetEntry}
          toggleRegexRule={toggleRegexRule}
          saveRegexRule={saveRegexRule}
          createSession={() => createSession(selectedCharacterId, selectedPresetId, selectedRegexProfileId)}
          loadSession={loadSession}
          regexTraces={regexTraces}
          mvuChanges={mvuChanges}
          variablesText={variablesText}
          variablesError={variablesError}
          setVariablesText={setVariablesText}
          saveVariables={saveVariables}
          memoryFile={memoryFile}
          memoryText={memoryText}
          memoryError={memoryError}
          memoryPolicy={memoryPolicy}
          memoryPolicyError={memoryPolicyError}
          switchMemoryFile={switchMemoryFile}
          setMemoryText={setMemoryText}
          saveMemory={saveMemory}
          saveMemoryPolicy={saveMemoryPolicy}
          worldbookAssets={worldbookAssets ?? []}
          worldbookPreviewInput={worldbookPreviewInput}
          worldbookPreviewLore={worldbookPreviewLore}
          worldbookPreviewError={worldbookPreviewError}
          setWorldbookPreviewInput={setWorldbookPreviewInput}
          previewWorldbooks={previewWorldbooks}
          toggleWorldbookEntry={toggleWorldbookEntry}
          saveWorldbookEntry={saveWorldbookEntry}
          regexPreviewInput={regexPreviewInput}
          regexPreviewOutput={regexPreviewOutput}
          regexPreviewError={regexPreviewError}
          setRegexPreviewInput={setRegexPreviewInput}
          previewRegex={previewRegex}
        />
      )}
    </main>
  );
}

function RpWorkspace({
  status,
  session,
  messages,
  events,
  compiledPrompt,
  greetings,
  selectedGreetingIndex,
  greetingError,
  activatedLore,
  draft,
  streamingText,
  setDraft,
  sendMessage,
  runSessionAction,
  applyGreeting,
  legacyCharacters,
  legacyPresets,
  legacyRegexProfiles,
  presetParamsText,
  presetParamsError,
  setPresetParamsText,
  savePresetParams,
  selectedCharacterId,
  selectedPresetId,
  selectedRegexProfileId,
  selectedHistoryId,
  sessionHistory,
  switchCharacter,
  characterDraft,
  characterEditorOpen,
  characterEditorError,
  characterImportError,
  setCharacterDraft,
  setCharacterEditorOpen,
  saveCharacter,
  importCharacterFile,
  switchPreset,
  switchRegexProfile,
  togglePresetEntry,
  toggleRegexRule,
  saveRegexRule,
  createSession,
  loadSession,
  regexTraces,
  mvuChanges,
  variablesText,
  variablesError,
  setVariablesText,
  saveVariables,
  memoryFile,
  memoryText,
  memoryError,
  memoryPolicy,
  memoryPolicyError,
  switchMemoryFile,
  setMemoryText,
  saveMemory,
  saveMemoryPolicy,
  worldbookAssets,
  worldbookPreviewInput,
  worldbookPreviewLore,
  worldbookPreviewError,
  setWorldbookPreviewInput,
  previewWorldbooks,
  toggleWorldbookEntry,
  saveWorldbookEntry,
  regexPreviewInput,
  regexPreviewOutput,
  regexPreviewError,
  setRegexPreviewInput,
  previewRegex,
}: {
  status: string;
  session: TavernSession | null;
  messages: ChatMessage[];
  events: TavernEvent[];
  compiledPrompt: CompiledPrompt | null;
  greetings: string[];
  selectedGreetingIndex: number;
  greetingError: string;
  activatedLore: ActivatedLoreItem[];
  draft: string;
  streamingText: string;
  setDraft: Dispatch<SetStateAction<string>>;
  sendMessage: (content?: string) => Promise<void>;
  runSessionAction: (action: 'reroll' | 'rollback' | 'continue') => Promise<void>;
  applyGreeting: (index: number) => Promise<void>;
  legacyCharacters: LegacyCharacterItem[];
  legacyPresets: LegacyPresetItem[];
  legacyRegexProfiles: LegacyRegexProfileItem[];
  presetParamsText: string;
  presetParamsError: string;
  setPresetParamsText: Dispatch<SetStateAction<string>>;
  savePresetParams: () => Promise<void>;
  selectedCharacterId: string;
  selectedPresetId: string;
  selectedRegexProfileId: string;
  selectedHistoryId: string;
  sessionHistory: SessionHistoryItem[];
  switchCharacter: (characterId: string) => void;
  characterDraft: CharacterDraft;
  characterEditorOpen: boolean;
  characterEditorError: string;
  characterImportError: string;
  setCharacterDraft: Dispatch<SetStateAction<CharacterDraft>>;
  setCharacterEditorOpen: Dispatch<SetStateAction<boolean>>;
  saveCharacter: () => Promise<void>;
  importCharacterFile: (file: File) => Promise<void>;
  switchPreset: (presetId: string) => void;
  switchRegexProfile: (regexProfileId: string) => void;
  togglePresetEntry: (presetId: string, entryId: string, enabled: boolean) => Promise<void>;
  toggleRegexRule: (profileId: string, ruleId: string, enabled: boolean) => Promise<void>;
  saveRegexRule: (profileId: string, ruleId: string, draft: RegexRuleDraft) => Promise<void>;
  createSession: () => Promise<void>;
  loadSession: (sessionId: string) => Promise<void>;
  regexTraces: RegexTraceItem[];
  mvuChanges: MvuChangeItem[];
  variablesText: string;
  variablesError: string;
  setVariablesText: Dispatch<SetStateAction<string>>;
  saveVariables: () => Promise<void>;
  memoryFile: MemoryFile;
  memoryText: string;
  memoryError: string;
  memoryPolicy: MemoryPolicy;
  memoryPolicyError: string;
  switchMemoryFile: (file: MemoryFile) => Promise<void>;
  setMemoryText: Dispatch<SetStateAction<string>>;
  saveMemory: () => Promise<void>;
  saveMemoryPolicy: (patch: Partial<MemoryPolicy>) => Promise<void>;
  worldbookAssets: NonNullable<SessionWorldbooksPayload['worldbooks']>;
  worldbookPreviewInput: string;
  worldbookPreviewLore: ActivatedLoreItem[];
  worldbookPreviewError: string;
  setWorldbookPreviewInput: Dispatch<SetStateAction<string>>;
  previewWorldbooks: () => Promise<void>;
  toggleWorldbookEntry: (bookId: string, uid: string | number, disabled: boolean) => Promise<void>;
  saveWorldbookEntry: (bookId: string, uid: string | number, draft: WorldbookEntryDraft) => Promise<void>;
  regexPreviewInput: string;
  regexPreviewOutput: string;
  regexPreviewError: string;
  setRegexPreviewInput: Dispatch<SetStateAction<string>>;
  previewRegex: () => Promise<void>;
}) {
  const filteredSessionHistory = sessionHistory.filter((item) => item.characterId === selectedCharacterId);
  const selectedPreset = legacyPresets.find((preset) => preset.id === selectedPresetId);
  const selectedRegexProfile = legacyRegexProfiles.find((profile) => profile.id === selectedRegexProfileId);
  const selectedCharacter = legacyCharacters.find((character) => character.id === selectedCharacterId);
  const canSwitchGreeting = messages.every((message) => message.role !== 'user');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [selectedEvent, setSelectedEvent] = useState<TavernEvent | null>(null);
  const [editingWorldbookEntry, setEditingWorldbookEntry] = useState<{ bookId: string; uid: string | number } | null>(null);
  const [worldbookEntryDraft, setWorldbookEntryDraft] = useState<WorldbookEntryDraft>(draftFromWorldbookEntry());
  const [editingRegexRule, setEditingRegexRule] = useState<{ profileId: string; ruleId: string } | null>(null);
  const [regexRuleDraft, setRegexRuleDraft] = useState<RegexRuleDraft>(draftFromRegexRule());
  const [relationPanelOpen, setRelationPanelOpen] = useState(false);
  const relationPreview = memoryFile === 'relations.md'
    ? memoryText.trim()
    : '点击后会切换到当前会话的 relations.md，本地展示角色关系、亲密度、阵营、冲突和最近变化。';
  const eventTypes = useMemo(() => Array.from(new Set(events.map((event) => event.type))).sort(), [events]);
  const eventTypeCounts = useMemo(
    () =>
      events.reduce<Record<string, number>>((counts, event) => {
        counts[event.type] = (counts[event.type] ?? 0) + 1;
        return counts;
      }, {}),
    [events],
  );
  const filteredEvents = useMemo(
    () => (eventTypeFilter === 'all' ? events : events.filter((event) => event.type === eventTypeFilter)),
    [eventTypeFilter, events],
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  return (
    <div className="rp-layout">
      <aside className="rp-sidebar">
        <div className="rp-library-header">
          <div className="rp-library-title">
            <span className="rp-library-icon"><UserRound size={15} /></span>
            <strong>Characters</strong>
          </div>
          <button type="button" className="rp-close-button" aria-label="close"><X size={15} /></button>
        </div>
        <label className="rp-library-button rp-import-button">
          <UserRound size={15} />
          导入角色卡 JSON / PNG
          <input
            type="file"
            accept=".json,.png,application/json,image/png"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void importCharacterFile(file);
            }}
          />
        </label>
        {characterImportError && <p className="rp-import-error">{characterImportError}</p>}
        <div className="rp-library-actions">
          <button type="button" className="primary"><Plus size={16} /></button>
          <button type="button"><Archive size={16} /></button>
          <button type="button"><CircleDot size={16} /></button>
        </div>
        <label className="rp-search">
          <Search size={15} />
          <input placeholder='Search characters or -tag:"text"' />
        </label>
        <div className="rp-library-filters">
          <button type="button" className="active">All</button>
          <button type="button">Favs</button>
          <button type="button">Non-favs</button>
          <button type="button">Tags ({legacyCharacters.length})</button>
        </div>

        <div className="rp-sidebar-section presets">
          <div className="rp-section-label">
            <Sparkles size={13} />
            <span>PRESET</span>
          </div>
          <label className="rp-preset-select">
            <span>
              {selectedPreset
                ? `${selectedPreset.entries.filter((entry) => entry.enabled).length}/${selectedPreset.entries.length} enabled`
                : 'Prompt Manager'}
            </span>
            <select value={selectedPresetId} onChange={(event) => switchPreset(event.target.value)}>
              <option value="">不使用预设</option>
              {legacyPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>{preset.name}</option>
              ))}
            </select>
          </label>
          {selectedPreset && (
            <div className="rp-asset-toggle-list" aria-label="预设条目开关">
              {selectedPreset.entries.slice(0, 8).map((entry) => (
                <button
                  type="button"
                  key={entry.id}
                  className={`rp-asset-toggle ${entry.enabled ? 'enabled' : ''}`}
                  onClick={() => void togglePresetEntry(selectedPreset.id, entry.id, !entry.enabled)}
                >
                  <span className="rp-toggle-dot" aria-hidden="true" />
                  <span>
                    <strong>{entry.name || entry.role}</strong>
                    <small>{entry.role} · order {entry.injection_order}</small>
                  </span>
                  <em>{entry.enabled ? 'ON' : 'OFF'}</em>
                </button>
              ))}
              {selectedPreset.entries.length > 8 && (
                <p className="rp-asset-more">还有 {selectedPreset.entries.length - 8} 个条目可在完整编辑器中管理</p>
              )}
              <div className="rp-preset-params-editor">
                <div className="rp-variables-header">
                  <strong>Sampling Params</strong>
                  <button type="button" onClick={() => void savePresetParams()}>保存</button>
                </div>
                <textarea
                  value={presetParamsText}
                  spellCheck={false}
                  onChange={(event) => setPresetParamsText(event.target.value)}
                />
                {presetParamsError ? <p>{presetParamsError}</p> : <em>可覆盖 temperature、top_p、top_k、max_tokens、context_limit 等采样参数。</em>}
              </div>
            </div>
          )}
        </div>

        <div className="rp-sidebar-section presets">
          <div className="rp-section-label">
            <CircleDot size={13} />
            <span>REGEX</span>
          </div>
          <label className="rp-preset-select">
            <span>{selectedRegexProfile ? `${selectedRegexProfile.rules.filter((rule) => rule.enabled).length} enabled rules` : 'Regex Pipeline'}</span>
            <select value={selectedRegexProfileId} onChange={(event) => switchRegexProfile(event.target.value)}>
              <option value="">不使用正则</option>
              {legacyRegexProfiles.map((profile) => (
                <option key={profile.id} value={profile.id}>{profile.name}</option>
              ))}
            </select>
          </label>
          {selectedRegexProfile && (
            <div className="rp-asset-toggle-list" aria-label="正则规则开关">
              {selectedRegexProfile.rules.slice(0, 8).map((rule) => (
                <div className="rp-regex-rule-editor-shell" key={rule.id}>
                  <button
                    type="button"
                    className={`rp-asset-toggle ${rule.enabled ? 'enabled' : ''}`}
                    onClick={() => void toggleRegexRule(selectedRegexProfile.id, rule.id, !rule.enabled)}
                  >
                    <span className="rp-toggle-dot" aria-hidden="true" />
                    <span>
                      <strong>{rule.scriptName || rule.id}</strong>
                      <small>{rule.stage}{rule.warnings?.length ? ` · ${rule.warnings[0]}` : ''}</small>
                    </span>
                    <em>{rule.enabled ? 'ON' : 'OFF'}</em>
                  </button>
                  <button
                    type="button"
                    className="rp-inline-edit-button"
                    onClick={() => {
                      setEditingRegexRule({ profileId: selectedRegexProfile.id, ruleId: rule.id });
                      setRegexRuleDraft(draftFromRegexRule(rule));
                    }}
                  >
                    编辑规则
                  </button>
                  {editingRegexRule?.profileId === selectedRegexProfile.id && editingRegexRule.ruleId === rule.id && (
                    <div className="rp-regex-rule-editor">
                      <label>
                        <span>Script name</span>
                        <input
                          value={regexRuleDraft.scriptName}
                          onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, scriptName: event.target.value }))}
                        />
                      </label>
                      <label>
                        <span>Find regex</span>
                        <textarea
                          value={regexRuleDraft.findRegex}
                          onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, findRegex: event.target.value }))}
                        />
                      </label>
                      <label>
                        <span>Replace string</span>
                        <textarea
                          value={regexRuleDraft.replaceString}
                          onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, replaceString: event.target.value }))}
                        />
                      </label>
                      <div className="rp-regex-rule-grid">
                        <label>
                          <span>Flags</span>
                          <input
                            value={regexRuleDraft.flags}
                            onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, flags: event.target.value }))}
                          />
                        </label>
                        <label>
                          <span>Order</span>
                          <input
                            value={regexRuleDraft.order}
                            onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, order: event.target.value }))}
                          />
                        </label>
                      </div>
                      <label>
                        <span>Stage</span>
                        <select
                          value={regexRuleDraft.stage}
                          onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, stage: event.target.value as RegexStage }))}
                        >
                          {regexStages.map((stage) => (
                            <option key={stage} value={stage}>{stage}</option>
                          ))}
                        </select>
                      </label>
                      <label className="rp-regex-enabled-line">
                        <input
                          type="checkbox"
                          checked={regexRuleDraft.enabled}
                          onChange={(event) => setRegexRuleDraft((draft) => ({ ...draft, enabled: event.target.checked }))}
                        />
                        <span>Enabled</span>
                      </label>
                      <div className="rp-character-form-actions">
                        <button type="button" onClick={() => setEditingRegexRule(null)}>取消</button>
                        <button
                          type="button"
                          className="primary"
                          onClick={() => void saveRegexRule(selectedRegexProfile.id, rule.id, regexRuleDraft)}
                        >
                          保存规则
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {selectedRegexProfile.rules.length > 8 && (
                <p className="rp-asset-more">还有 {selectedRegexProfile.rules.length - 8} 条规则可在完整编辑器中管理</p>
              )}
            </div>
          )}
        </div>

        <div className="rp-sidebar-section">
          <div className="rp-section-label">
            <UserRound size={13} />
            <span>CHARACTERS ({legacyCharacters.length || 1})</span>
          </div>
          <div className="rp-character-list">
            <button
              type="button"
              className={`rp-character-card ${selectedCharacterId === 'demo-character' ? 'active' : ''}`}
              onClick={() => switchCharacter('demo-character')}
            >
              <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=DemoCharacter&backgroundColor=3d2238&radius=50" alt="" />
              <span>
                <strong>Demo Character</strong>
                <small>chara_card_v2, spec demo</small>
                <em># demo tokens</em>
              </span>
            </button>
            {legacyCharacters.slice(0, 12).map((character) => (
              <button
                type="button"
                key={character.id}
                className={`rp-character-card ${selectedCharacterId === character.id ? 'active' : ''}`}
                onClick={() => switchCharacter(character.id)}
              >
                <img src={`https://api.dicebear.com/9.x/adventurer/svg?seed=${encodeURIComponent(character.id)}&backgroundColor=3d2238,4d2f45,2f2545&radius=50`} alt="" />
                <span>
                  <strong>{character.data.name || character.id}</strong>
                  <small>chara_card_v2, spec ...</small>
                  <em># ~{Math.max(1200, character.data.description.length * 24).toLocaleString()} tokens</em>
                </span>
              </button>
            ))}
          </div>
          <div className="rp-character-editor">
            <button
              type="button"
              className="rp-library-button"
              disabled={!selectedCharacter}
              onClick={() => setCharacterEditorOpen((open) => !open)}
            >
              <UserRound size={15} />
              {characterEditorOpen ? '收起角色卡编辑器' : '编辑当前角色卡'}
            </button>
            <button
              type="button"
              className="rp-library-button"
              disabled={!session}
              onClick={() => {
                setRelationPanelOpen((open) => !open);
                void switchMemoryFile('relations.md');
              }}
            >
              <Network size={15} />
              {relationPanelOpen ? '收起关系网' : '查看关系网'}
            </button>
            {relationPanelOpen && (
              <div className="rp-relation-panel">
                <div className="rp-variables-header">
                  <strong>关系网 · relations.md</strong>
                  <button type="button" onClick={() => void saveMemory()}>保存</button>
                </div>
                <textarea
                  value={memoryFile === 'relations.md' ? memoryText : relationPreview}
                  disabled={memoryFile !== 'relations.md'}
                  spellCheck={false}
                  onChange={(event) => setMemoryText(event.target.value)}
                />
                {memoryError ? <p>{memoryError}</p> : <em>用于 RP 模式的人物关系、事件牵连和目标变化；默认只写入本地 Tavern Memory。</em>}
              </div>
            )}
            {characterEditorOpen && selectedCharacter && (
              <div className="rp-character-form">
                <label>
                  <span>Name</span>
                  <input
                    value={characterDraft.name}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, name: event.target.value }))}
                  />
                </label>
                <label>
                  <span>Description</span>
                  <textarea
                    value={characterDraft.description}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, description: event.target.value }))}
                  />
                </label>
                <label>
                  <span>Personality</span>
                  <textarea
                    value={characterDraft.personality}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, personality: event.target.value }))}
                  />
                </label>
                <label>
                  <span>Scenario</span>
                  <textarea
                    value={characterDraft.scenario}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, scenario: event.target.value }))}
                  />
                </label>
                <label>
                  <span>First Message</span>
                  <textarea
                    value={characterDraft.first_mes}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, first_mes: event.target.value }))}
                  />
                </label>
                <label>
                  <span>Message Example</span>
                  <textarea
                    value={characterDraft.mes_example}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, mes_example: event.target.value }))}
                  />
                </label>
                <label>
                  <span>Alternate Greetings</span>
                  <textarea
                    value={characterDraft.alternate_greetings}
                    placeholder={'每条备选开场白用一行 --- 分隔'}
                    onChange={(event) => setCharacterDraft((draft) => ({ ...draft, alternate_greetings: event.target.value }))}
                  />
                </label>
                <div className="rp-character-form-actions">
                  <button type="button" onClick={() => setCharacterDraft(draftFromCharacter(selectedCharacter))}>重置</button>
                  <button type="button" className="primary" onClick={() => void saveCharacter()}>保存角色卡</button>
                </div>
                {characterEditorError ? <p>{characterEditorError}</p> : <em>保存后写入 data/characters，并保留 SillyTavern 扩展字段。</em>}
              </div>
            )}
          </div>
        </div>

        <div className="rp-sidebar-section history">
          <div className="rp-section-label">
            <MessageCircle size={13} />
            <span>CHAT HISTORY ({filteredSessionHistory.length})</span>
          </div>
          <div className="rp-history-list">
            {filteredSessionHistory.length === 0 && (
              <button type="button" className="rp-history-card active" onClick={() => void createSession()}>
                <ScrollText size={15} />
                <span>
                  <strong>该角色暂无聊天记录</strong>
                  <small>点击创建当前角色的新会话</small>
                </span>
              </button>
            )}
            {filteredSessionHistory.map((item) => (
              <button
                type="button"
                className={`rp-history-card ${selectedHistoryId === item.id ? 'active' : ''}`}
                key={item.id}
                onClick={() => void loadSession(item.id)}
              >
                <ScrollText size={15} />
                <span>
                  <strong>{item.title}</strong>
                  <small>{formatHistoryTime(item.lastMessageAt)} · {item.messageCount} messages</small>
                  {item.preview && <em>{item.preview}</em>}
                </span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      <section className="rp-workspace">
        <header className="rp-topbar">
          <div>
            <h1>新一代 Agent 酒馆</h1>
            <p>当前预设：{selectedPreset?.name ?? '未启用'}，下一轮消息会注入到 Prompt Pipeline。</p>
          </div>
          <span className={`rp-status ${status}`}>{status}</span>
        </header>

        <div className="rp-content">
          <section className="rp-chat-panel">
            <div className="rp-session-toolbar">
              <button type="button" disabled={!session || messages.length === 0 || status === 'running'} onClick={() => void runSessionAction('reroll')}>
                重生成
              </button>
              <button type="button" disabled={!session || messages.length === 0 || status === 'running'} onClick={() => void runSessionAction('rollback')}>
                回滚一轮
              </button>
              <button type="button" disabled={!session || messages.length === 0 || status === 'running'} onClick={() => void runSessionAction('continue')}>
                继续
              </button>
            </div>
            <div className="rp-greeting-switcher">
              <div>
                <strong>Opening</strong>
                <span>{canSwitchGreeting ? '可在首轮前切换角色开场白' : '已有用户消息后锁定，避免改写历史'}</span>
              </div>
              <select
                value={selectedGreetingIndex}
                disabled={!session || !canSwitchGreeting || greetings.length === 0}
                onChange={(event) => void applyGreeting(Number(event.target.value))}
              >
                <option value={-1}>未选择开场白</option>
                {greetings.map((greeting, index) => (
                  <option key={`${index}_${greeting.slice(0, 20)}`} value={index}>
                    {index === 0 ? '默认开场白' : `备选开场白 ${index}`} · {greeting.replace(/\s+/g, ' ').slice(0, 28)}
                  </option>
                ))}
              </select>
              {greetingError && <em>{greetingError}</em>}
            </div>
            <div className="rp-messages">
              {messages.length === 0 && !streamingText ? (
                <div className="rp-empty">
                  <MessageCircle size={28} />
                  <strong>等待第一轮 RP 对话</strong>
                  <span>输入角色行动、对白，或直接使用 /agent 调用智能体。</span>
                </div>
              ) : (
                messages.map((message) => (
                  <article key={message.id} className={`rp-message ${message.role}`}>
                    <span>{message.role === 'user' ? '你' : 'AI'}</span>
                    <p>{message.content}</p>
                  </article>
                ))
              )}
              {streamingText && (
                <article className="rp-message assistant streaming">
                  <span>AI</span>
                  <p>{streamingText}</p>
                </article>
              )}
            </div>
            <form className="rp-composer" onSubmit={handleSubmit}>
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="输入一轮 RP 对话，或 /agent 直接调用智能体..."
              />
              <button type="submit" disabled={!draft.trim() || !session}>
                <Send size={18} />
                发送
              </button>
            </form>
          </section>

          <aside className="rp-event-panel">
            <h2>Context Inspector</h2>
            <div className="rp-context-summary">
              <span>{compiledPrompt?.summary.blockCount ?? 0} blocks</span>
              <span>~{(compiledPrompt?.summary.totalEstimatedTokens ?? 0).toLocaleString()} tokens</span>
            </div>
            <div className="rp-worldbook-panel">
              <strong>Worldbook Activated ({activatedLore.length})</strong>
              {activatedLore.length ? (
                activatedLore.map((entry) => (
                  <div className="rp-worldbook-entry" key={`${entry.uid}_${entry.comment}`}>
                    <span>{entry.comment || `Entry ${entry.uid}`}</span>
                    <em>{entry.constant ? 'constant' : entry.keys.join(', ') || 'keyword'} · ~{entry.estimatedTokens} tokens</em>
                  </div>
                ))
              ) : (
                <p>暂无触发条目。输入命中关键词后会注入 worldInfoBefore/After。</p>
              )}
            </div>
            <div className="rp-asset-panel">
              <strong>Worldbook Assets ({worldbookAssets.reduce((sum, book) => sum + book.entries.length, 0)})</strong>
              {worldbookAssets.length ? (
                worldbookAssets.slice(0, 4).map((book) => (
                  <details key={book.id}>
                    <summary>{book.name} · {book.entries.filter((entry) => !entry.disabled).length}/{book.entries.length} enabled</summary>
                    {book.entries.slice(0, 5).map((entry) => (
                      <div className="rp-asset-entry" key={`${book.id}_${entry.uid}`}>
                        <div className="rp-asset-entry-head">
                          <span>{entry.comment || `Entry ${entry.uid}`}</span>
                          <button type="button" onClick={() => void toggleWorldbookEntry(book.id, entry.uid, !entry.disabled)}>
                            {entry.disabled ? 'OFF' : 'ON'}
                          </button>
                        </div>
                        <em>{entry.disabled ? 'disabled' : entry.constant ? 'constant' : entry.keys.join(', ') || 'keyword'} · order {entry.order} · ~{entry.estimatedTokens} tokens</em>
                        <p>{entry.preview}</p>
                        <button
                          type="button"
                          className="rp-inline-edit-button"
                          onClick={() => {
                            setEditingWorldbookEntry({ bookId: book.id, uid: entry.uid });
                            setWorldbookEntryDraft(draftFromWorldbookEntry(entry));
                          }}
                        >
                          编辑条目
                        </button>
                        {editingWorldbookEntry?.bookId === book.id && editingWorldbookEntry.uid === entry.uid && (
                          <div className="rp-worldbook-entry-editor">
                            <label>
                              <span>Primary keys</span>
                              <textarea
                                value={worldbookEntryDraft.keys}
                                onChange={(event) => setWorldbookEntryDraft((draft) => ({ ...draft, keys: event.target.value }))}
                              />
                            </label>
                            <label>
                              <span>Secondary keys</span>
                              <textarea
                                value={worldbookEntryDraft.secondaryKeys}
                                onChange={(event) => setWorldbookEntryDraft((draft) => ({ ...draft, secondaryKeys: event.target.value }))}
                              />
                            </label>
                            <label>
                              <span>Content</span>
                              <textarea
                                value={worldbookEntryDraft.content}
                                onChange={(event) => setWorldbookEntryDraft((draft) => ({ ...draft, content: event.target.value }))}
                              />
                            </label>
                            <div className="rp-character-form-actions">
                              <button type="button" onClick={() => setEditingWorldbookEntry(null)}>取消</button>
                              <button
                                type="button"
                                className="primary"
                                onClick={() => void saveWorldbookEntry(book.id, entry.uid, worldbookEntryDraft)}
                              >
                                保存条目
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </details>
                ))
              ) : (
                <p>当前角色暂无可展示世界书。</p>
              )}
            </div>
            <div className="rp-asset-panel worldbook-preview">
              <div className="rp-variables-header">
                <strong>Worldbook Preview</strong>
                <button type="button" onClick={() => void previewWorldbooks()}>预览</button>
              </div>
              <textarea value={worldbookPreviewInput} onChange={(event) => setWorldbookPreviewInput(event.target.value)} />
              {worldbookPreviewError ? (
                <p>{worldbookPreviewError}</p>
              ) : worldbookPreviewLore.length ? (
                <div className="rp-worldbook-preview-results">
                  {worldbookPreviewLore.map((entry) => (
                    <div className="rp-worldbook-entry" key={`preview_${entry.uid}_${entry.comment}`}>
                      <span>{entry.comment || `Entry ${entry.uid}`}</span>
                      <em>{entry.constant ? 'constant' : entry.keys.join(', ') || 'keyword'} · ~{entry.estimatedTokens} tokens</em>
                    </div>
                  ))}
                </div>
              ) : (
                <em>输入关键词后点击预览，可提前看到本轮会注入的 lore。</em>
              )}
            </div>
            <div className="rp-regex-panel">
              <strong>Regex Applied ({regexTraces.length})</strong>
              {regexTraces.length ? (
                regexTraces.slice().reverse().map((trace, index) => (
                  <div className="rp-regex-entry" key={`${trace.stage}_${trace.ruleName}_${index}`}>
                    <span>{trace.ruleName}</span>
                    <em>
                      {trace.stage} · {trace.beforeHash} → {trace.afterHash}
                      {trace.skipped ? ` · skipped: ${trace.reason ?? 'unsafe replacement'}` : ''}
                    </em>
                  </div>
                ))
              ) : (
                <p>暂无正则命中。选择正则 profile 并发送消息后会显示替换 trace。</p>
              )}
            </div>
            <div className="rp-asset-panel regex-preview">
              <div className="rp-variables-header">
                <strong>Regex Preview</strong>
                <button type="button" onClick={() => void previewRegex()}>预览</button>
              </div>
              <textarea value={regexPreviewInput} onChange={(event) => setRegexPreviewInput(event.target.value)} />
              {regexPreviewError ? <p>{regexPreviewError}</p> : <em>{regexPreviewOutput || '输入测试文本后点击预览，使用 render 阶段规则。'}</em>}
            </div>
            <div className="rp-mvu-panel">
              <strong>MVU Updated ({mvuChanges.length})</strong>
              {mvuChanges.length ? (
                mvuChanges.map((change, index) => (
                  <div className="rp-mvu-entry" key={`${change.op}_${change.path}_${index}`}>
                    <span>{change.op} · {change.path}</span>
                    <em>{change.from ? `${change.from} → ` : ''}{formatMvuValue(change.value)}</em>
                  </div>
                ))
              ) : (
                <p>暂无变量更新。Assistant 输出 UpdateVariable 块后会自动更新 variables.json 并从正文剥离。</p>
              )}
            </div>
            <div className="rp-variables-panel">
              <div className="rp-variables-header">
                <strong>Variables Inspector</strong>
                <button type="button" onClick={() => void saveVariables()}>保存</button>
              </div>
              <textarea
                value={variablesText}
                onChange={(event) => setVariablesText(event.target.value)}
                spellCheck={false}
              />
              {variablesError ? <p>{variablesError}</p> : <em>会话变量保存到 data/variables，并优先继承旧角色 variables.json。</em>}
            </div>
            <div className="rp-memory-panel">
              <div className="rp-variables-header">
                <strong>Memory Manager</strong>
                <button type="button" onClick={() => void saveMemory()}>保存</button>
              </div>
              <select value={memoryFile} onChange={(event) => void switchMemoryFile(event.target.value as MemoryFile)}>
                {memoryFiles.map((file) => (
                  <option key={file} value={file}>{file}</option>
                ))}
              </select>
              <textarea
                value={memoryText}
                onChange={(event) => setMemoryText(event.target.value)}
                spellCheck={false}
              />
              {memoryError ? <p>{memoryError}</p> : <em>长期记忆保存到 data/memory/sessionId，可按文件切换维护。</em>}
              <div className="rp-memory-policy">
                <label>
                  <input
                    type="checkbox"
                    checked={memoryPolicy.tavernMemoryEnabled}
                    onChange={(event) => void saveMemoryPolicy({ tavernMemoryEnabled: event.target.checked })}
                  />
                  <span>
                    <strong>Tavern Memory</strong>
                    <small>RP 剧情、变量、关系、事件、目标默认写入本地 data/memory。</small>
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={memoryPolicy.ohMyPiMemoryEnabled}
                    onChange={(event) => void saveMemoryPolicy({ ohMyPiMemoryEnabled: event.target.checked })}
                  />
                  <span>
                    <strong>oh-my-pi Memory</strong>
                    <small>预留开关；默认不把敏感 RP 剧情写入 Agent 长期记忆。</small>
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={memoryPolicy.allowRpMemoryToOhMyPi}
                    disabled={!memoryPolicy.ohMyPiMemoryEnabled}
                    onChange={(event) => void saveMemoryPolicy({ allowRpMemoryToOhMyPi: event.target.checked })}
                  />
                  <span>
                    <strong>允许 RP 记忆进入 oh-my-pi</strong>
                    <small>仅在你明确允许时，剧情摘要才可交给外部 Agent memory。</small>
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={memoryPolicy.retainUserPreferencesToOhMyPi}
                    disabled={!memoryPolicy.ohMyPiMemoryEnabled}
                    onChange={(event) => void saveMemoryPolicy({ retainUserPreferencesToOhMyPi: event.target.checked })}
                  />
                  <span>
                    <strong>保留用户偏好到 oh-my-pi</strong>
                    <small>只用于非剧情偏好、工具使用习惯等低敏信息。</small>
                  </span>
                </label>
                {memoryPolicyError && <p>{memoryPolicyError}</p>}
              </div>
            </div>
            {compiledPrompt?.summary.warnings.length ? (
              <div className="rp-context-warnings">
                {compiledPrompt.summary.warnings.slice(0, 3).map((warning) => (
                  <code key={warning}>{warning}</code>
                ))}
              </div>
            ) : null}
            <div className="rp-prompt-blocks">
              {compiledPrompt?.blocks.length ? (
                compiledPrompt.blocks.map((block) => (
                  <details className="rp-prompt-block" key={block.id} open={block.id === 'preset'}>
                    <summary>
                      <span>{block.label}</span>
                      <em>{block.source} · ~{block.estimatedTokens} tokens</em>
                    </summary>
                    <p>{block.content}</p>
                  </details>
                ))
              ) : (
                <p>暂无编译上下文，创建会话或发送消息后会显示 Prompt blocks。</p>
              )}
            </div>
            <h2 className="rp-panel-subtitle">事件流</h2>
            <div className="rp-event-toolbar">
              <label>
                <span>类型过滤</span>
                <select
                  value={eventTypeFilter}
                  onChange={(event) => {
                    setEventTypeFilter(event.target.value);
                    setSelectedEvent(null);
                  }}
                >
                  <option value="all">全部事件 ({events.length})</option>
                  {eventTypes.map((type) => (
                    <option key={type} value={type}>
                      {type} ({eventTypeCounts[type] ?? 0})
                    </option>
                  ))}
                </select>
              </label>
              <span>{filteredEvents.length} shown</span>
            </div>
            <div className="rp-events">
              {filteredEvents.length ? (
                filteredEvents.slice().reverse().map((event, index) => (
                  <button
                    type="button"
                    key={`${event.type}_${index}`}
                    className={`rp-event ${selectedEvent === event ? 'selected' : ''}`}
                    onClick={() => setSelectedEvent(event)}
                  >
                    <strong>{event.type}</strong>
                    <span>{summarizeEvent(event)}</span>
                    <em>点击查看 raw event</em>
                  </button>
                ))
              ) : (
                <p>{events.length ? '当前过滤条件下暂无事件。' : '暂无事件，发送消息后这里会显示 Agent runtime 流。'}</p>
              )}
            </div>
            {selectedEvent && (
              <div className="rp-event-detail" role="region" aria-label="Raw event detail">
                <div className="rp-variables-header">
                  <strong>{selectedEvent.type}</strong>
                  <button type="button" onClick={() => setSelectedEvent(null)}>关闭</button>
                </div>
                <code>{JSON.stringify(selectedEvent, null, 2)}</code>
              </div>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}

function summarizeEvent(event: TavernEvent) {
  if (event.type === 'message_delta' && 'delta' in event && typeof event.delta === 'string') {
    return event.delta.replace(/\s+/g, ' ').slice(0, 80) || 'streaming message delta';
  }
  if (event.type === 'tool_execution_start' && 'toolName' in event) {
    return `tool start · ${String(event.toolName)}`;
  }
  if (event.type === 'tool_execution_result' && 'toolName' in event) {
    return `tool result · ${String(event.toolName)}`;
  }
  if (event.type === 'agent_error' && 'error' in event) {
    return String(event.error).slice(0, 100);
  }
  if (event.type === 'worldbook_activated' && 'entries' in event && Array.isArray(event.entries)) {
    return `${event.entries.length} lore entries activated`;
  }
  if (event.type === 'regex_applied' && 'ruleName' in event) {
    return `${String(event.stage ?? 'stage')} · ${String(event.ruleName)}`;
  }
  if (event.type === 'memory_updated' && 'files' in event && Array.isArray(event.files)) {
    return `updated ${event.files.join(', ')}`;
  }
  return JSON.stringify(event).replace(/\s+/g, ' ').slice(0, 100);
}

function formatHistoryTime(value: string) {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return '刚刚';
  return time.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMvuValue(value: unknown) {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function Panel({
  title,
  icon,
  children,
  className = '',
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="section-title">
        {icon}
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Meter({ label, value, width, tone }: { label: string; value: string; width: string; tone: string }) {
  return (
    <div className="meter-row">
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <div className={`meter ${tone}`}><span style={{ width }} /></div>
    </div>
  );
}

function SliderLine({ label, value, width }: { label: string; value: string; width: string }) {
  return (
    <div className="slider-line">
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <div className="slider-track"><span style={{ width }} /></div>
    </div>
  );
}
