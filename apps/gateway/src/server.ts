import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { createAgentSession } from '@agent-tavern/agent-runtime';
import type { AgentMemoryRecord, AgentSessionLike } from '@agent-tavern/agent-runtime';
import { assemblePrompt } from '@agent-tavern/prompt-engine';
import { normalizeCharacterCard, normalizePreset, normalizeRegexProfile, normalizeWorldBook, parseCharacterCardJson, parseCharacterCardPng } from '@agent-tavern/st-compat';
import type { CharacterCard, ChatMessage, Preset, RegexProfile, RegexRule, RegexStage, TavernEvent, WorldBook, WorldBookEntry } from '@agent-tavern/shared';
import Fastify from 'fastify';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { characterImportLimitBytes, estimateCharacterImportBytes, stripDataUrl } from './services/character-import-policy.js';
import { EventBus } from './services/event-bus.js';
import { LegacyAirpStore } from './services/legacy-airp-store.js';
import { loadMemoryPolicy, normalizeMemoryPolicy, saveMemoryPolicy } from './services/memory-policy.js';
import type { MemoryPolicy } from './services/memory-policy.js';
import { resolveDataPath, rpSecurityPolicy } from './services/security-policy.js';
import { SessionStore } from './services/session-store.js';

const app = Fastify({ logger: true });
const sessions = new SessionStore();
const events = new EventBus();
const legacyStore = new LegacyAirpStore();
const agents = new Map<string, AgentSessionLike>();
const variablesRoot = resolveDataPath('variables');
const memoryRoot = resolveDataPath('memory');
const memoryFiles = ['project.md', 'reference.md', 'feedback.md', 'user.md', 'story_plan.md', 'relations.md', 'events.md', 'goals.md', 'worldbook-index.json'] as const;
const maxCharacterImportBytes = characterImportLimitBytes();
type MemoryFile = typeof memoryFiles[number];

await app.register(cors, { origin: true });
await app.register(websocket);

app.get('/api/health', async () => ({
  ok: true,
  service: 'agent-tavern-gateway',
  time: new Date().toISOString(),
  legacyRoot: legacyStore.getRoot(),
  security: rpSecurityPolicy(),
}));

app.get('/api/security', async () => ({
  ok: true,
  security: rpSecurityPolicy(),
}));

app.get('/api/settings/memory-policy', async () => ({
  ok: true,
  policy: await loadMemoryPolicy(),
}));

app.put('/api/settings/memory-policy', async (request, reply) => {
  const body = request.body as { policy?: Partial<MemoryPolicy> } | undefined;
  if (!body?.policy || typeof body.policy !== 'object' || Array.isArray(body.policy)) {
    return reply.code(400).send({ ok: false, error: 'policy object is required' });
  }
  const policy = normalizeMemoryPolicy(body.policy);
  await saveMemoryPolicy(policy);
  return { ok: true, policy };
});

app.get('/api/characters', async () => {
  const result = await legacyStore.listCharacters();
  const local = await listDataAssets<CharacterCard>('characters');
  type CharacterListItem = Pick<CharacterCard, 'id' | 'spec' | 'data'> & { sourceFile: string; source: 'legacy' | 'data' };
  const merged = mergeById(
    result.items.map((item): CharacterListItem => ({ ...item, source: 'legacy' })),
    local.map((card): CharacterListItem => ({ id: card.id, spec: card.spec, data: card.data, sourceFile: assetPath('characters', card.id), source: 'data' })),
  );
  return { ok: true, characters: merged, errors: result.errors };
});

app.get('/api/characters/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const character = await getCharacterAsset(id);
  if (!character) return reply.code(404).send({ ok: false, error: 'character not found' });
  return { ok: true, character };
});

app.put('/api/characters/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { character?: unknown } | undefined;
  if (!body?.character) return reply.code(400).send({ ok: false, error: 'character is required' });
  const character = normalizeCharacterCard(body.character, id);
  await saveDataAsset('characters', character.id, character);
  return { ok: true, character };
});

app.post('/api/characters/import', async (request, reply) => {
  const body = request.body as Partial<{ id: string; filename: string; text: string; json: unknown; pngBase64: string; character: unknown }> | undefined;
  if (!body) return reply.code(400).send({ ok: false, error: 'import payload is required' });
  const importBytes = estimateCharacterImportBytes(body);
  if (importBytes > maxCharacterImportBytes) {
    return reply.code(413).send({
      ok: false,
      error: `character import exceeds ${(maxCharacterImportBytes / 1024 / 1024).toFixed(1)} MiB limit`,
      limitBytes: maxCharacterImportBytes,
    });
  }
  const id = body.id?.trim() || stableIdFromFilename(body.filename, 'imported-character');
  let character: CharacterCard;
  try {
    if (body.pngBase64) {
      character = parseCharacterCardPng(Buffer.from(stripDataUrl(body.pngBase64), 'base64'), id);
    } else if (body.text !== undefined) {
      character = parseCharacterCardJson(body.text, id);
    } else if (body.json !== undefined) {
      character = normalizeCharacterCard(body.json, id);
    } else if (body.character !== undefined) {
      character = normalizeCharacterCard(body.character, id);
    } else {
      return reply.code(400).send({ ok: false, error: 'text, json, character, or pngBase64 is required' });
    }
  } catch (error) {
    return reply.code(400).send({ ok: false, error: error instanceof Error ? error.message : 'failed to import character' });
  }
  await saveDataAsset('characters', character.id, character);
  return { ok: true, character };
});

app.get('/api/presets', async () => {
  const result = await legacyStore.listPresets();
  const local = await listDataAssets<Preset>('presets');
  return { ok: true, presets: mergeById(result.items, local), errors: result.errors };
});

app.get('/api/presets/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const preset = await getPresetAsset(id);
  if (!preset) return reply.code(404).send({ ok: false, error: 'preset not found' });
  return { ok: true, preset };
});

app.put('/api/presets/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { preset?: unknown } | undefined;
  if (!body?.preset) return reply.code(400).send({ ok: false, error: 'preset is required' });
  const preset = normalizePreset(body.preset, id);
  await saveDataAsset('presets', preset.id, preset);
  return { ok: true, preset };
});

app.patch('/api/presets/:id/entries/:entryId', async (request, reply) => {
  const { id, entryId } = request.params as { id: string; entryId: string };
  const body = request.body as { enabled?: boolean } | undefined;
  const preset = await getPresetAsset(id);
  if (!preset) return reply.code(404).send({ ok: false, error: 'preset not found' });
  const entry = preset.entries.find((item) => item.id === entryId);
  if (!entry) return reply.code(404).send({ ok: false, error: 'preset entry not found' });
  entry.enabled = body?.enabled ?? !entry.enabled;
  await saveDataAsset('presets', preset.id, preset);
  return { ok: true, preset };
});

app.get('/api/regex', async () => {
  const result = await legacyStore.listRegexProfiles();
  const local = await listDataAssets<RegexProfile>('regex');
  return { ok: true, profiles: mergeById(result.items, local), errors: result.errors };
});

app.get('/api/regex/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const profile = await getRegexAsset(id);
  if (!profile) return reply.code(404).send({ ok: false, error: 'regex profile not found' });
  return { ok: true, profile };
});

app.put('/api/regex/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { profile?: unknown } | undefined;
  if (!body?.profile) return reply.code(400).send({ ok: false, error: 'regex profile is required' });
  const profile = normalizeRegexProfile(body.profile, id);
  await saveDataAsset('regex', profile.id, profile);
  return { ok: true, profile };
});

app.patch('/api/regex/:id/rules/:ruleId', async (request, reply) => {
  const { id, ruleId } = request.params as { id: string; ruleId: string };
  const body = request.body as Partial<Pick<RegexRule, 'scriptName' | 'findRegex' | 'replaceString' | 'flags' | 'enabled' | 'stage' | 'order' | 'scope'>> | undefined;
  const profile = await getRegexAsset(id);
  if (!profile) return reply.code(404).send({ ok: false, error: 'regex profile not found' });
  const rule = profile.rules.find((item) => item.id === ruleId);
  if (!rule) return reply.code(404).send({ ok: false, error: 'regex rule not found' });
  if (body?.scriptName !== undefined) rule.scriptName = String(body.scriptName);
  if (body?.findRegex !== undefined) rule.findRegex = String(body.findRegex);
  if (body?.replaceString !== undefined) rule.replaceString = String(body.replaceString);
  if (body?.flags !== undefined) rule.flags = normalizeRegexFlags(String(body.flags));
  if (body?.enabled !== undefined) rule.enabled = Boolean(body.enabled);
  if (body?.stage !== undefined) {
    if (!isRegexStage(body.stage)) return reply.code(400).send({ ok: false, error: 'invalid regex stage' });
    rule.stage = body.stage;
  }
  if (body?.order !== undefined) rule.order = Number.isFinite(Number(body.order)) ? Number(body.order) : rule.order;
  if (body?.scope !== undefined && (body.scope === 'user' || body.scope === 'assistant' || body.scope === 'system' || body.scope === 'all')) {
    rule.scope = body.scope;
  }
  rule.warnings = buildRegexRuleWarnings(rule.replaceString);
  await saveDataAsset('regex', profile.id, profile);
  return { ok: true, profile };
});

app.post('/api/regex/:id/preview', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { text?: string; stage?: RegexStage } | undefined;
  const profile = await getRegexAsset(id);
  if (!profile) return reply.code(404).send({ ok: false, error: 'regex profile not found' });
  const text = body?.text ?? '';
  const stage = body?.stage ?? 'render';
  const result = applyRegexStage(profile, stage, text);
  return { ok: true, input: text, output: result.text, traces: result.traces };
});

app.get('/api/worldbooks', async () => {
  const local = await listDataAssets<WorldBook>('worldbooks');
  return { ok: true, worldbooks: local };
});

app.get('/api/worldbooks/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const worldbook = await readDataAsset<WorldBook>('worldbooks', id);
  if (!worldbook) return reply.code(404).send({ ok: false, error: 'worldbook not found' });
  return { ok: true, worldbook };
});

app.put('/api/worldbooks/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { worldbook?: unknown } | undefined;
  if (!body?.worldbook) return reply.code(400).send({ ok: false, error: 'worldbook is required' });
  const worldbook = normalizeWorldBook(body.worldbook, id);
  await saveDataAsset('worldbooks', worldbook.id, worldbook);
  return { ok: true, worldbook };
});

app.patch('/api/worldbooks/:id/entries/:uid', async (request, reply) => {
  const { id, uid } = request.params as { id: string; uid: string };
  const body = request.body as Partial<{ disable: boolean; content: string; key: string[]; keysecondary: string[] }> | undefined;
  const worldbook = await readDataAsset<WorldBook>('worldbooks', id);
  if (!worldbook) return reply.code(404).send({ ok: false, error: 'worldbook not found' });
  const entry = worldbook.entries.find((item) => String(item.uid) === uid);
  if (!entry) return reply.code(404).send({ ok: false, error: 'worldbook entry not found' });
  if (body?.disable !== undefined) entry.disable = body.disable;
  if (body?.content !== undefined) entry.content = body.content;
  if (body?.key !== undefined) entry.key = body.key;
  if (body?.keysecondary !== undefined) entry.keysecondary = body.keysecondary;
  await saveDataAsset('worldbooks', worldbook.id, worldbook);
  return { ok: true, worldbook };
});

app.post('/api/sessions', async (request) => {
  const body = request.body as Partial<{ characterId: string; personaId: string; presetId: string; regexProfileId: string }> | undefined;
  const session = sessions.create(body ?? {});
  const character = await getCharacterAsset(session.characterId) ?? demoCharacter;
  const [firstGreeting] = getCharacterGreetings(character);
  if (firstGreeting) {
    sessions.appendMessage(session.id, {
      id: `greeting_${Date.now()}`,
      role: 'assistant',
      content: firstGreeting,
      createdAt: new Date().toISOString(),
    });
  }
  events.emit(session.id, { type: 'session_created', sessionId: session.id });
  return { ok: true, session: sessions.get(session.id), messages: sessions.listMessages(session.id) };
});

app.get('/api/sessions', async () => ({ ok: true, sessions: sessions.list() }));

app.get('/api/sessions/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  return { ok: true, session, messages: sessions.listMessages(id), events: events.list(id) };
});

app.get('/api/sessions/:id/greetings', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const character = await getCharacterAsset(session.characterId) ?? demoCharacter;
  return { ok: true, greetings: getCharacterGreetings(character), selectedIndex: selectedGreetingIndex(sessions.listMessages(id), character) };
});

app.post('/api/sessions/:id/greeting', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { index?: number } | undefined;
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const messages = sessions.listMessages(id);
  if (messages.some((message) => message.role === 'user')) {
    return reply.code(409).send({ ok: false, error: 'cannot switch greeting after user messages exist' });
  }
  const character = await getCharacterAsset(session.characterId) ?? demoCharacter;
  const greetings = getCharacterGreetings(character);
  const index = Number.isInteger(body?.index) ? body!.index! : 0;
  const content = greetings[index];
  if (!content) return reply.code(400).send({ ok: false, error: 'greeting index is invalid' });
  const nextMessages = sessions.replaceMessages(id, [{
    id: `greeting_${Date.now()}`,
    role: 'assistant',
    content,
    createdAt: new Date().toISOString(),
  }]);
  events.emit(id, { type: 'session_created', sessionId: id });
  return { ok: true, session: sessions.get(id), messages: nextMessages, greetings, selectedIndex: index };
});

app.post('/api/sessions/:id/messages', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { content?: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  if (!body?.content?.trim()) return reply.code(400).send({ ok: false, error: 'content is required' });

  const result = await runAssistantTurn(id, session, body.content, { appendUser: true });
  return { ok: true, ...result };
});

app.post('/api/sessions/:id/reroll', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });

  sessions.removeLastAssistantMessage(id);
  const lastUser = [...sessions.listMessages(id)].reverse().find((message) => message.role === 'user');
  if (!lastUser) return reply.code(400).send({ ok: false, error: 'no user message to reroll' });

  const result = await runAssistantTurn(id, session, lastUser.rawContent ?? lastUser.content, { appendUser: false });
  return { ok: true, ...result };
});

app.post('/api/sessions/:id/rollback', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });

  const messages = sessions.rollbackLastExchange(id);
  const next = sessions.update(id, { state: 'idle' }) ?? session;
  events.emit(id, { type: 'session_created', sessionId: id });
  return { ok: true, session: next, messages };
});

app.post('/api/sessions/:id/continue', async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { content?: string } | undefined;
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const instruction = body?.content?.trim() || '请自然续写上一条回复，不要重复已经说过的内容。';

  const result = await runAssistantTurn(id, session, instruction, { appendUser: false });
  return { ok: true, ...result };
});

async function runAssistantTurn(id: string, session: NonNullable<ReturnType<SessionStore['get']>>, content: string, options: { appendUser: boolean }) {
  const regexProfile = session.regexProfileId ? await getRegexAsset(session.regexProfileId) : undefined;
  const inputResult = applyRegexStage(regexProfile, 'input_pre', content);
  for (const trace of inputResult.traces) {
    events.emit(id, { type: 'regex_applied', sessionId: id, ...trace });
  }

  if (options.appendUser) {
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}`,
      role: 'user',
      content: inputResult.text,
      rawContent: inputResult.text === content ? undefined : content,
      createdAt: new Date().toISOString(),
    };
    sessions.appendMessage(id, userMessage);
  }
  sessions.update(id, { state: 'running' });

  const worldbooks = await getCharacterWorldBooksAsset(session.characterId);
  const activatedLore = activateWorldBookEntries(worldbooks, sessions.listMessages(id), inputResult.text);
  const preset = session.presetId ? await getPresetAsset(session.presetId) : undefined;
  const variables = await loadVariables(id, session.characterId);
  const agent = getAgent(id);
  const memory = await loadPromptMemory(id, session.characterId);
  const externalMemory = await recallExternalAgentMemory(id, agent, inputResult.text);
  const historyResult = applyRegexHistory(
    regexProfile,
    options.appendUser ? sessions.listMessages(id).slice(0, -1) : sessions.listMessages(id),
  );
  for (const trace of historyResult.traces) {
    events.emit(id, { type: 'regex_applied', sessionId: id, ...trace });
  }
  const compiledRaw = assemblePrompt({
    character: await getCharacterAsset(session.characterId) ?? demoCharacter,
    preset,
    activatedLore,
    history: historyResult.history,
    userMessage: inputResult.text,
    variables,
    memory: mergeExternalPromptMemory(memory, externalMemory),
    persona: { name: 'User' },
  });
  const promptResult = applyRegexStage(regexProfile, 'prompt_pre', compiledRaw.system);
  for (const trace of promptResult.traces) {
    events.emit(id, { type: 'regex_applied', sessionId: id, ...trace });
  }
  const compiled = {
    ...compiledRaw,
    system: promptResult.text,
    blocks: promptResult.text === compiledRaw.system
      ? compiledRaw.blocks
      : compiledRaw.blocks.map((block) => block.id === 'main' ? { ...block, content: promptResult.text } : block),
  };
  events.emit(id, { type: 'worldbook_activated', sessionId: id, entries: summarizeLore(activatedLore) });
  events.emit(id, { type: 'prompt_compiled', sessionId: id, summary: compiled.summary });

  void agent.prompt(inputResult.text).then(async (content) => {
    const outputPre = applyRegexStage(regexProfile, 'output_pre_mvu', content);
    for (const trace of outputPre.traces) {
      events.emit(id, { type: 'regex_applied', sessionId: id, ...trace });
    }
    const outputPost = applyRegexStage(regexProfile, 'output_post_mvu', outputPre.text);
    for (const trace of outputPost.traces) {
      events.emit(id, { type: 'regex_applied', sessionId: id, ...trace });
    }
    const mvuResult = await applyMvuBlocks(id, session.characterId, outputPost.text);
    if (mvuResult.changes.length > 0) {
      events.emit(id, { type: 'mvu_updated', sessionId: id, changes: mvuResult.changes });
    }
    sessions.appendMessage(id, {
      id: `msg_${Date.now()}`,
      role: 'assistant',
      content: mvuResult.text,
      rawContent: mvuResult.text === content ? undefined : content,
      createdAt: new Date().toISOString(),
    });
    await updateMemoryAfterTurn(id, session.characterId, inputResult.text, mvuResult.text);
    sessions.update(id, { state: 'done' });
    events.emit(id, {
      type: 'agent_done',
      sessionId: id,
      messageId: `msg_${Date.now()}`,
      content: mvuResult.text,
    });
  }).catch((error: unknown) => {
    sessions.update(id, { state: 'error' });
    events.emit(id, { type: 'agent_error', sessionId: id, error: error instanceof Error ? error.message : String(error) });
  });

  return { session: sessions.get(id), compiled, activatedLore: summarizeLore(activatedLore) };
}

app.get('/api/sessions/:id/context', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const worldbooks = await getCharacterWorldBooksAsset(session.characterId);
  const activatedLore = activateWorldBookEntries(worldbooks, sessions.listMessages(id), '');
  const preset = session.presetId ? await getPresetAsset(session.presetId) : undefined;
  const regexProfile = session.regexProfileId ? await getRegexAsset(session.regexProfileId) : undefined;
  const variables = await loadVariables(id, session.characterId);
  const memory = await loadPromptMemory(id, session.characterId);
  const historyResult = applyRegexHistory(regexProfile, sessions.listMessages(id));
  for (const trace of historyResult.traces) {
    events.emit(id, { type: 'regex_applied', sessionId: id, ...trace });
  }
  const compiledRaw = assemblePrompt({
    character: await getCharacterAsset(session.characterId) ?? demoCharacter,
    preset,
    activatedLore,
    history: historyResult.history,
    userMessage: '',
    variables,
    memory,
    persona: { name: 'User' },
  });
  const promptResult = applyRegexStage(regexProfile, 'prompt_pre', compiledRaw.system);
  const compiled = {
    ...compiledRaw,
    system: promptResult.text,
    blocks: promptResult.text === compiledRaw.system
      ? compiledRaw.blocks
      : compiledRaw.blocks.map((block) => block.id === 'main' ? { ...block, content: promptResult.text } : block),
  };
  return { ok: true, compiled, activatedLore: summarizeLore(activatedLore), security: rpSecurityPolicy() };
});

app.get('/api/sessions/:id/worldbooks', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const worldbooks = await getCharacterWorldBooksAsset(session.characterId);
  return { ok: true, worldbooks: summarizeWorldbookAssets(worldbooks) };
});

app.patch('/api/sessions/:id/worldbooks/:bookId/entries/:uid', async (request, reply) => {
  const { id, bookId, uid } = request.params as { id: string; bookId: string; uid: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const body = request.body as Partial<{ disable: boolean; content: string; key: string[]; keysecondary: string[] }> | undefined;
  const worldbooks = await getCharacterWorldBooksAsset(session.characterId);
  const sourceBook = worldbooks.find((book) => book.id === bookId);
  if (!sourceBook) return reply.code(404).send({ ok: false, error: 'worldbook not found' });
  const worldbook: WorldBook = {
    ...sourceBook,
    entries: sourceBook.entries.map((entry) => ({
      ...entry,
      key: [...entry.key],
      keysecondary: [...entry.keysecondary],
      extensions: entry.extensions ? { ...entry.extensions } : undefined,
    })),
    extensions: sourceBook.extensions ? { ...sourceBook.extensions } : undefined,
  };
  const entry = worldbook.entries.find((item) => String(item.uid) === uid);
  if (!entry) return reply.code(404).send({ ok: false, error: 'worldbook entry not found' });
  if (body?.disable !== undefined) entry.disable = body.disable;
  if (body?.content !== undefined) entry.content = body.content;
  if (body?.key !== undefined) entry.key = body.key;
  if (body?.keysecondary !== undefined) entry.keysecondary = body.keysecondary;
  await saveDataAsset('worldbooks', worldbook.id, worldbook);
  const refreshed = await getCharacterWorldBooksAsset(session.characterId);
  const activatedLore = activateWorldBookEntries(refreshed, sessions.listMessages(id), '');
  events.emit(id, { type: 'worldbook_activated', sessionId: id, entries: summarizeLore(activatedLore) });
  return { ok: true, worldbooks: summarizeWorldbookAssets(refreshed), activatedLore: summarizeLore(activatedLore) };
});

app.post('/api/sessions/:id/worldbooks/preview', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const body = request.body as { text?: string; limit?: number } | undefined;
  const worldbooks = await getCharacterWorldBooksAsset(session.characterId);
  const limit = Math.max(1, Math.min(12, body?.limit ?? 6));
  const activatedLore = activateWorldBookEntries(worldbooks, sessions.listMessages(id), body?.text ?? '', limit);
  return { ok: true, activatedLore: summarizeLore(activatedLore) };
});

app.get('/api/sessions/:id/variables', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const variables = await loadVariables(id, session.characterId);
  return { ok: true, variables };
});

app.put('/api/sessions/:id/variables', async (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  const body = request.body as { variables?: unknown } | undefined;
  if (!body?.variables || typeof body.variables !== 'object' || Array.isArray(body.variables)) {
    return reply.code(400).send({ ok: false, error: 'variables object is required' });
  }
  const variables = body.variables as Record<string, unknown>;
  await saveVariables(id, variables);
  events.emit(id, {
    type: 'mvu_updated',
    sessionId: id,
    changes: [{ op: 'replace', path: '$', value: 'manual variables edit' }],
  });
  return { ok: true, variables };
});

app.get('/api/sessions/:id/memory/:file', async (request, reply) => {
  const { id, file } = request.params as { id: string; file: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  if (!isMemoryFile(file)) return reply.code(400).send({ ok: false, error: 'unsupported memory file' });
  const content = await loadMemoryFile(id, session.characterId, file);
  return { ok: true, file, content };
});

app.put('/api/sessions/:id/memory/:file', async (request, reply) => {
  const { id, file } = request.params as { id: string; file: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });
  if (!isMemoryFile(file)) return reply.code(400).send({ ok: false, error: 'unsupported memory file' });
  const body = request.body as { content?: unknown } | undefined;
  if (typeof body?.content !== 'string') {
    return reply.code(400).send({ ok: false, error: 'content string is required' });
  }
  await saveMemoryFile(id, file, body.content);
  events.emit(id, { type: 'memory_updated', sessionId: id, files: [file] });
  return { ok: true, file, content: body.content };
});

app.get('/api/sessions/:id/events', { websocket: true }, (socket, request) => {
  const { id } = request.params as { id: string };
  for (const event of events.list(id)) {
    socket.send(JSON.stringify(event));
  }
  const unsubscribe = events.subscribe(id, (event) => socket.send(JSON.stringify(event)));
  socket.on('close', unsubscribe);
});

app.get('/api/sessions/:id/events/sse', (request, reply) => {
  const { id } = request.params as { id: string };
  const session = sessions.get(id);
  if (!session) return reply.code(404).send({ ok: false, error: 'session not found' });

  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  reply.hijack();

  const send = (event: TavernEvent) => {
    reply.raw.write(`event: ${event.type}\n`);
    reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  for (const event of events.list(id)) {
    send(event);
  }

  const heartbeat = setInterval(() => {
    reply.raw.write(`: heartbeat ${Date.now()}\n\n`);
  }, 25_000);
  const unsubscribe = events.subscribe(id, send);
  request.raw.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

function getAgent(sessionId: string) {
  const existing = agents.get(sessionId);
  if (existing) return existing;
  const agent = createAgentSession(sessionId);
  // The gateway emits agent_done after post-processing and persistence, so
  // clients never refresh the session before the assistant message exists.
  agent.subscribe((event) => {
    if (event.type !== 'agent_done') events.emit(sessionId, event);
  });
  agents.set(sessionId, agent);
  return agent;
}

function activateWorldBookEntries(worldbooks: WorldBook[], history: ChatMessage[], userMessage: string, limit = 3): WorldBookEntry[] {
  const scanText = [
    ...history.slice(-6).map((message) => message.content),
    userMessage,
  ].join('\n').toLowerCase();

  return worldbooks
    .flatMap((book) => book.entries.map((entry) => ({ book, entry })))
    .filter(({ entry }) => !entry.disable && entry.content.trim())
    .filter(({ entry }) => {
      if (entry.constant) return true;
      const legacyEntry = entry as WorldBookEntry & { keys?: unknown; secondary_keys?: unknown };
      const primaryKeys = normalizeWorldBookKeys(entry.key ?? legacyEntry.keys);
      const secondaryKeys = normalizeWorldBookKeys(entry.keysecondary ?? legacyEntry.secondary_keys);
      const primaryMatched = primaryKeys.length > 0 && primaryKeys.some((key) => scanText.includes(key.toLowerCase()));
      if (!primaryMatched) return false;
      if (!entry.selective || secondaryKeys.length === 0) return true;
      return secondaryKeys.some((key) => scanText.includes(key.toLowerCase()));
    })
    .filter(({ entry }) => !entry.useProbability || entry.probability >= 100 || Math.random() * 100 <= entry.probability)
    .sort((a, b) => a.entry.order - b.entry.order)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

function normalizeWorldBookKeys(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((key): key is string => typeof key === 'string' && key.trim().length > 0);
  if (typeof value === 'string') return value.split(/[，,\s]+/).map((key) => key.trim()).filter(Boolean);
  return [];
}

function summarizeLore(entries: WorldBookEntry[]) {
  return entries.map((entry) => ({
    uid: entry.uid,
    comment: entry.comment,
    keys: entry.key,
    secondaryKeys: entry.keysecondary,
    constant: entry.constant,
    selective: entry.selective,
    order: entry.order,
    position: entry.position,
    estimatedTokens: Math.ceil(entry.content.length / 3.5),
  }));
}

function summarizeWorldbookAssets(worldbooks: WorldBook[]) {
  return worldbooks.map((book) => ({
    id: book.id,
    name: book.name,
    description: book.description,
    entries: book.entries.map((entry) => ({
      uid: entry.uid,
      comment: entry.comment,
      keys: entry.key,
      secondaryKeys: entry.keysecondary,
      constant: entry.constant,
      selective: entry.selective,
      disabled: entry.disable,
      order: entry.order,
      position: entry.position,
      estimatedTokens: Math.ceil(entry.content.length / 3.5),
      content: entry.content,
      preview: entry.content.replace(/\s+/g, ' ').trim().slice(0, 180),
    })),
  }));
}

function getCharacterGreetings(character: CharacterCard) {
  return [
    character.data.first_mes,
    ...character.data.alternate_greetings,
  ].map((greeting) => greeting.trim()).filter(Boolean);
}

function selectedGreetingIndex(messages: ChatMessage[], character: CharacterCard) {
  const firstAssistant = messages.find((message) => message.role === 'assistant');
  if (!firstAssistant) return -1;
  return getCharacterGreetings(character).findIndex((greeting) => greeting === firstAssistant.content);
}

function applyRegexHistory(profile: RegexProfile | undefined, history: ChatMessage[]) {
  const traces: Array<{ stage: string; ruleName: string; beforeHash: string; afterHash: string; skipped?: boolean; reason?: string }> = [];
  const nextHistory = history.map((message) => {
    const result = applyRegexStage(profile, 'history_pre', message.content);
    traces.push(...result.traces);
    if (result.text === message.content) return message;
    return {
      ...message,
      content: result.text,
      rawContent: message.rawContent ?? message.content,
    };
  });

  return { history: nextHistory, traces };
}

function applyRegexStage(profile: RegexProfile | undefined, stage: RegexStage, text: string) {
  const traces: Array<{ stage: string; ruleName: string; beforeHash: string; afterHash: string; skipped?: boolean; reason?: string }> = [];
  let current = text;
  const rules = (profile?.rules ?? [])
    .filter((rule) => rule.enabled && rule.stage === stage && rule.findRegex)
    .sort((a, b) => a.order - b.order);

  for (const rule of rules) {
    const before = current;
    try {
      const regex = new RegExp(rule.findRegex, normalizeRegexFlags(rule.flags));
      const dangerousWarning = rule.warnings?.find((warning) =>
        warning.includes('script tag') || warning.includes('inline event handler') || warning.includes('javascript protocol'),
      );
      if (dangerousWarning) {
        if (regex.test(before)) {
          const hash = shortHash(before);
          traces.push({
            stage,
            ruleName: rule.scriptName,
            beforeHash: hash,
            afterHash: hash,
            skipped: true,
            reason: dangerousWarning,
          });
        }
        continue;
      }
      current = current.replace(regex, rule.replaceString);
      if (current !== before) {
        traces.push({
          stage,
          ruleName: rule.scriptName,
          beforeHash: shortHash(before),
          afterHash: shortHash(current),
        });
      }
    } catch {
      // Skip invalid legacy regex rules; migration diagnostics can surface them later.
    }
  }

  return { text: current, traces };
}

function normalizeRegexFlags(flags: string) {
  return Array.from(new Set((flags || 'gm').replace(/[^dgimsuvy]/g, '').split(''))).join('') || 'gm';
}

function isRegexStage(value: unknown): value is RegexStage {
  return value === 'input_pre'
    || value === 'history_pre'
    || value === 'prompt_pre'
    || value === 'output_pre_mvu'
    || value === 'output_post_mvu'
    || value === 'render';
}

function buildRegexRuleWarnings(replaceString: string): string[] {
  const warnings: string[] = [];
  if (/<script[\s>]/i.test(replaceString)) warnings.push('replaceString contains script tag');
  if (/on\w+=/i.test(replaceString)) warnings.push('replaceString contains inline event handler');
  if (/javascript:/i.test(replaceString)) warnings.push('replaceString contains javascript protocol');
  return warnings;
}

function shortHash(value: string) {
  return createHash('sha256').update(value).digest('hex').slice(0, 10);
}

function stableIdFromFilename(filename: string | undefined, fallback: string) {
  const base = (filename ?? fallback).replace(/\.[^.]+$/, '').trim() || fallback;
  return base
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}_.-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || fallback;
}

type MvuOperation = {
  op?: string;
  path?: string;
  from?: string;
  value?: unknown;
  delta?: number;
  index?: number;
};

type MvuChange = {
  op: string;
  path: string;
  from?: string;
  value?: unknown;
};

async function applyMvuBlocks(sessionId: string, characterId: string, text: string): Promise<{ text: string; changes: MvuChange[] }> {
  const operations = extractMvuOperations(text);
  const stripped = stripMvuBlocks(text);
  if (operations.length === 0) {
    return { text: stripped, changes: [] };
  }

  const variables = await loadVariables(sessionId, characterId);
  const changes: MvuChange[] = [];
  for (const operation of operations) {
    const change = applyMvuOperation(variables, operation);
    if (change) changes.push(change);
  }

  if (changes.length > 0) {
    await saveVariables(sessionId, variables);
  }

  return { text: stripped, changes };
}

function extractMvuOperations(text: string): MvuOperation[] {
  const operations: MvuOperation[] = [];
  const blockPattern = /<UpdateVariable>([\s\S]*?)<\/UpdateVariable>/gi;
  for (const blockMatch of text.matchAll(blockPattern)) {
    const block = blockMatch[1] ?? '';
    const patchMatch = block.match(/<JSONPatch>([\s\S]*?)<\/JSONPatch>/i);
    const jsonText = cleanJsonPayload(patchMatch?.[1] ?? block);
    try {
      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed)) {
        operations.push(...parsed.filter(isMvuOperation));
      } else if (isMvuOperation(parsed)) {
        operations.push(parsed);
      } else if (parsed && typeof parsed === 'object') {
        operations.push(...Object.entries(parsed).map(([key, value]) => ({ op: 'replace', path: key, value })));
      }
    } catch {
      // Malformed MVU blocks are ignored for now; diagnostics can be surfaced later.
    }
  }
  return operations;
}

function stripMvuBlocks(text: string) {
  return text.replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, '').trim();
}

function cleanJsonPayload(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
}

function isMvuOperation(value: unknown): value is MvuOperation {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function applyMvuOperation(variables: Record<string, unknown>, operation: MvuOperation): MvuChange | undefined {
  const op = operation.op ?? 'replace';
  const pathValue = operation.path;
  if (!pathValue) return undefined;

  if (op === 'move' && operation.from) {
    const movedValue = removeAtPath(variables, operation.from);
    setAtPath(variables, pathValue, movedValue);
    return { op, path: pathValue, from: operation.from, value: movedValue };
  }

  if (op === 'remove') {
    const removed = removeAtPath(variables, pathValue);
    return { op, path: pathValue, value: removed };
  }

  if (op === 'delta') {
    const current = getAtPath(variables, pathValue);
    const next = Number(current ?? 0) + Number(operation.delta ?? operation.value ?? 0);
    setAtPath(variables, pathValue, next);
    return { op, path: pathValue, value: next };
  }

  if (op === 'insert') {
    insertAtPath(variables, pathValue, operation.value, operation.index);
    return { op, path: pathValue, value: operation.value };
  }

  setAtPath(variables, pathValue, operation.value);
  return { op: op === 'add' ? 'replace' : op, path: pathValue, value: operation.value };
}

function pathParts(pathValue: string) {
  if (pathValue.startsWith('/')) {
    return pathValue.split('/').slice(1).map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~')).filter(Boolean);
  }
  return pathValue.split('.').map((part) => part.trim()).filter(Boolean);
}

function getAtPath(target: Record<string, unknown>, pathValue: string): unknown {
  let current: unknown = target;
  for (const part of pathParts(pathValue)) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function setAtPath(target: Record<string, unknown>, pathValue: string, value: unknown) {
  const parts = pathParts(pathValue);
  const key = parts.pop();
  if (!key) return;
  let current: Record<string, unknown> = target;
  for (const part of parts) {
    if (!current[part] || typeof current[part] !== 'object' || Array.isArray(current[part])) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }
  current[key] = value;
}

function removeAtPath(target: Record<string, unknown>, pathValue: string) {
  const parts = pathParts(pathValue);
  const key = parts.pop();
  if (!key) return undefined;
  let current: unknown = target;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  if (Array.isArray(current)) {
    const index = Number(key);
    return Number.isInteger(index) ? current.splice(index, 1)[0] : undefined;
  }
  if (current && typeof current === 'object') {
    const record = current as Record<string, unknown>;
    const removed = record[key];
    delete record[key];
    return removed;
  }
  return undefined;
}

function insertAtPath(target: Record<string, unknown>, pathValue: string, value: unknown, index?: number) {
  const current = getAtPath(target, pathValue);
  if (Array.isArray(current)) {
    current.splice(index ?? current.length, 0, value);
    return;
  }
  setAtPath(target, pathValue, [value]);
}

async function loadVariables(sessionId: string, characterId: string): Promise<Record<string, unknown>> {
  const file = variablesPath(sessionId);
  try {
    const raw = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return legacyStore.getCharacterVariables(characterId);
  }
}

type DataAssetKind = 'characters' | 'presets' | 'worldbooks' | 'regex';

async function getCharacterAsset(id: string) {
  return await readDataAsset<CharacterCard>('characters', id) ?? await legacyStore.getCharacter(id);
}

async function getPresetAsset(id: string) {
  return await readDataAsset<Preset>('presets', id) ?? await legacyStore.getPreset(id);
}

async function getRegexAsset(id: string) {
  return await readDataAsset<RegexProfile>('regex', id) ?? await legacyStore.getRegexProfile(id);
}

async function getCharacterWorldBooksAsset(characterId: string) {
  const legacy = await legacyStore.getCharacterWorldBooks(characterId);
  const local = await listDataAssets<WorldBook>('worldbooks');
  const relatedLocal = local.filter((book) => book.id === characterId || book.id.startsWith(`${characterId}_`));
  return mergeById(legacy, relatedLocal);
}

async function listDataAssets<T extends { id: string }>(kind: DataAssetKind): Promise<T[]> {
  const directory = resolveDataPath(kind);
  try {
    const files = await fs.readdir(directory);
    const items: T[] = [];
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const id = file.slice(0, -'.json'.length);
      const item = await readDataAsset<T>(kind, id);
      if (item) items.push(item);
    }
    return items;
  } catch {
    return [];
  }
}

async function readDataAsset<T>(kind: DataAssetKind, id: string): Promise<T | undefined> {
  try {
    return JSON.parse(await fs.readFile(assetPath(kind, id), 'utf8')) as T;
  } catch {
    return undefined;
  }
}

async function saveDataAsset<T extends { id: string }>(kind: DataAssetKind, id: string, asset: T) {
  await fs.mkdir(resolveDataPath(kind), { recursive: true });
  await fs.writeFile(assetPath(kind, id), `${JSON.stringify(asset, null, 2)}\n`, 'utf8');
}

function assetPath(kind: DataAssetKind, id: string) {
  return resolveDataPath(kind, `${id}.json`);
}

function mergeById<T extends { id: string }>(fallback: T[], preferred: T[]) {
  const map = new Map<string, T>();
  for (const item of fallback) map.set(item.id, item);
  for (const item of preferred) map.set(item.id, item);
  return [...map.values()];
}

async function saveVariables(sessionId: string, variables: Record<string, unknown>) {
  await fs.mkdir(variablesRoot, { recursive: true });
  await fs.writeFile(variablesPath(sessionId), `${JSON.stringify(variables, null, 2)}\n`, 'utf8');
}

function isMemoryFile(file: string): file is MemoryFile {
  return (memoryFiles as readonly string[]).includes(file);
}

async function loadMemoryFile(sessionId: string, characterId: string, file: MemoryFile): Promise<string> {
  try {
    return await fs.readFile(memoryPath(sessionId, file), 'utf8');
  } catch {
    const initial = await buildInitialMemoryFile(sessionId, characterId, file);
    await saveMemoryFile(sessionId, file, initial);
    return initial;
  }
}

async function saveMemoryFile(sessionId: string, file: MemoryFile, content: string) {
  await fs.mkdir(path.join(memoryRoot, sessionId), { recursive: true });
  await fs.writeFile(memoryPath(sessionId, file), content, 'utf8');
}

async function loadPromptMemory(sessionId: string, characterId: string) {
  const [project, reference, user, storyPlan] = await Promise.all([
    loadMemoryFile(sessionId, characterId, 'project.md'),
    loadMemoryFile(sessionId, characterId, 'reference.md'),
    loadMemoryFile(sessionId, characterId, 'user.md'),
    loadMemoryFile(sessionId, characterId, 'story_plan.md'),
  ]);

  return {
    project: trimMemoryForPrompt(project),
    reference: trimMemoryForPrompt(reference),
    user: trimMemoryForPrompt(user),
    storyPlan: trimMemoryForPrompt(storyPlan),
  };
}

async function updateMemoryAfterTurn(sessionId: string, characterId: string, userInput: string, assistantOutput: string) {
  const policy = await loadMemoryPolicy();
  const updatedFiles: string[] = [];

  if (policy.tavernMemoryEnabled) {
    const now = new Date().toISOString();
    const project = await loadMemoryFile(sessionId, characterId, 'project.md');
    const storyPlan = await loadMemoryFile(sessionId, characterId, 'story_plan.md');
    const relations = await loadMemoryFile(sessionId, characterId, 'relations.md');
    const eventLog = await loadMemoryFile(sessionId, characterId, 'events.md');
    const goals = await loadMemoryFile(sessionId, characterId, 'goals.md');
    const messages = sessions.listMessages(sessionId);
    const turnNumber = messages.filter((message) => message.role === 'assistant').length;

    const projectEntry = [
      '',
      `## Turn ${turnNumber} · ${now}`,
      '',
      `- User: ${compactLine(userInput, 260)}`,
      `- Assistant: ${compactLine(assistantOutput, 360)}`,
      '',
    ].join('\n');
    await saveMemoryFile(sessionId, 'project.md', clampMemoryFile(`${project.trimEnd()}\n${projectEntry}`));

    const storyEntry = [
      '',
      `- Turn ${turnNumber}: ${compactLine(assistantOutput, 220)}`,
    ].join('\n');
    await saveMemoryFile(sessionId, 'story_plan.md', clampMemoryFile(`${storyPlan.trimEnd()}\n${storyEntry}`));

    const eventEntry = [
      '',
      `- Turn ${turnNumber} · ${now}: ${compactLine(`${userInput} / ${assistantOutput}`, 320)}`,
    ].join('\n');
    await saveMemoryFile(sessionId, 'events.md', clampMemoryFile(`${eventLog.trimEnd()}\n${eventEntry}`));

    updatedFiles.push('project.md', 'story_plan.md', 'events.md');
    const relationEntry = extractRelationMemory(turnNumber, userInput, assistantOutput);
    if (relationEntry) {
      await saveMemoryFile(sessionId, 'relations.md', clampMemoryFile(`${relations.trimEnd()}\n${relationEntry}`));
      updatedFiles.push('relations.md');
    }

    const goalEntry = extractGoalMemory(turnNumber, userInput, assistantOutput);
    if (goalEntry) {
      await saveMemoryFile(sessionId, 'goals.md', clampMemoryFile(`${goals.trimEnd()}\n${goalEntry}`));
      updatedFiles.push('goals.md');
    }
  }

  await retainExternalAgentMemory(sessionId, policy, userInput, assistantOutput);
  if (updatedFiles.length > 0) {
    events.emit(sessionId, { type: 'memory_updated', sessionId, files: updatedFiles });
  }
}

async function recallExternalAgentMemory(sessionId: string, agent: AgentSessionLike, query: string) {
  const policy = await loadMemoryPolicy();
  if (!policy.ohMyPiMemoryEnabled || typeof agent.recallMemory !== 'function') return '';
  try {
    const memories = await agent.recallMemory({ query, limit: 5 });
    return memories
      .map((memory) => typeof memory === 'string' ? memory : JSON.stringify(memory))
      .filter(Boolean)
      .slice(0, 5)
      .join('\n');
  } catch (error) {
    events.emit(sessionId, { type: 'agent_error', sessionId, error: error instanceof Error ? error.message : String(error) });
    return '';
  }
}

function mergeExternalPromptMemory(memory: Awaited<ReturnType<typeof loadPromptMemory>>, externalMemory: string) {
  if (!externalMemory.trim()) return memory;
  return {
    ...memory,
    reference: [memory.reference, '## oh-my-pi recalled memory', externalMemory.trim()].filter(Boolean).join('\n\n'),
  };
}

async function retainExternalAgentMemory(sessionId: string, policy: MemoryPolicy, userInput: string, assistantOutput: string) {
  if (!policy.ohMyPiMemoryEnabled) return;
  const agent = getAgent(sessionId);
  if (typeof agent.retainMemory !== 'function') return;
  const records: AgentMemoryRecord[] = [];
  if (policy.allowRpMemoryToOhMyPi) {
    records.push({
      scope: 'rp',
      content: compactLine(`${userInput} / ${assistantOutput}`, 520),
      metadata: { sessionId },
    });
  }
  const preference = policy.retainUserPreferencesToOhMyPi ? extractUserPreferenceMemory(userInput) : '';
  if (preference) {
    records.push({
      scope: 'user_preference',
      content: preference,
      metadata: { sessionId },
    });
  }
  for (const record of records) {
    try {
      await agent.retainMemory(record);
    } catch (error) {
      events.emit(sessionId, { type: 'agent_error', sessionId, error: error instanceof Error ? error.message : String(error) });
    }
  }
}

function trimMemoryForPrompt(content: string, maxChars = 2400) {
  const compact = content.trim();
  return compact.length <= maxChars ? compact : compact.slice(-maxChars);
}

function clampMemoryFile(content: string, maxChars = 20000) {
  return content.length <= maxChars ? content : content.slice(-maxChars);
}

function compactLine(content: string, maxChars: number) {
  const compact = content.replace(/\s+/g, ' ').trim();
  return compact.length <= maxChars ? compact : `${compact.slice(0, maxChars - 1)}…`;
}

function extractRelationMemory(turnNumber: number, userInput: string, assistantOutput: string) {
  const text = `${userInput}\n${assistantOutput}`;
  if (!/(关系|好感|信任|怀疑|朋友|敌人|同伴|家人|父亲|母亲|老师|同学|恋人|喜欢|讨厌|承诺|背叛)/i.test(text)) {
    return '';
  }
  return `\n- Turn ${turnNumber}: ${compactLine(text, 260)}`;
}

function extractGoalMemory(turnNumber: number, userInput: string, assistantOutput: string) {
  const text = `${userInput}\n${assistantOutput}`;
  if (!/(目标|计划|任务|下一步|打算|决定|需要|必须|寻找|调查|保护|逃离|完成|约定|线索)/i.test(text)) {
    return '';
  }
  return `\n- Turn ${turnNumber}: ${compactLine(text, 260)}`;
}

function extractUserPreferenceMemory(userInput: string) {
  if (!/(我喜欢|我偏好|我希望|以后|请记住|记住|不要|别再|请用|输出|格式|称呼)/i.test(userInput)) {
    return '';
  }
  return compactLine(userInput, 260);
}

async function buildInitialMemoryFile(sessionId: string, characterId: string, file: MemoryFile): Promise<string> {
  if (file === 'worldbook-index.json') {
    const worldbooks = await legacyStore.getCharacterWorldBooks(characterId);
    const index = worldbooks.map((book) => ({
      id: book.id,
      name: book.name,
      entries: book.entries.length,
      constant: book.entries.filter((entry) => entry.constant).length,
      selective: book.entries.filter((entry) => entry.selective).length,
    }));
    return `${JSON.stringify(index, null, 2)}\n`;
  }

  const session = sessions.get(sessionId);
  const headings: Record<Exclude<MemoryFile, 'worldbook-index.json'>, string> = {
    'project.md': '项目记忆',
    'reference.md': '引用资料',
    'feedback.md': '用户反馈',
    'user.md': '用户画像',
    'story_plan.md': '剧情计划',
    'relations.md': '关系记忆',
    'events.md': '事件时间线',
    'goals.md': '目标与线索',
  };
  const variables = await loadVariables(sessionId, characterId);
  const variablePreview = Object.keys(variables).length
    ? `\n\n## 初始变量\n\n\`\`\`json\n${JSON.stringify(variables, null, 2)}\n\`\`\`\n`
    : '\n';

  return [
    `# ${headings[file]}`,
    '',
    `- Session: ${sessionId}`,
    `- Character: ${session?.characterId ?? characterId}`,
    `- Created: ${new Date().toISOString()}`,
    variablePreview,
  ].join('\n');
}

function memoryPath(sessionId: string, file: MemoryFile) {
  return resolveDataPath('memory', sessionId, file);
}

function variablesPath(sessionId: string) {
  return resolveDataPath('variables', `${sessionId}.json`);
}

const demoCharacter: CharacterCard = {
  id: 'demo-character',
  spec: 'chara_card_v2',
  data: {
    name: 'Demo Character',
    description: 'A placeholder character used while the SillyTavern import pipeline is being wired.',
    personality: 'Helpful, direct, and narrative-aware.',
    scenario: 'The first Agent Tavern development session.',
    first_mes: '你好，新的酒馆已经点灯。',
    mes_example: '',
    alternate_greetings: [],
    tags: ['demo'],
    extensions: {},
  },
};

const port = Number(process.env.AGENT_TAVERN_PORT ?? 8787);
await app.listen({ host: '127.0.0.1', port });
