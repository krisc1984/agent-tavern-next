import type { ChatMessage, TavernSession } from '@agent-tavern/shared';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export type SessionSummary = TavernSession & {
  title: string;
  messageCount: number;
  lastMessageAt: string;
  preview: string;
};

export class SessionStore {
  private readonly sessions = new Map<string, TavernSession>();
  private readonly messages = new Map<string, ChatMessage[]>();
  private readonly sessionsDir: string;
  private readonly chatsDir: string;

  constructor(private readonly dataRoot = path.resolve(process.cwd(), 'data')) {
    this.sessionsDir = path.join(dataRoot, 'sessions');
    this.chatsDir = path.join(dataRoot, 'chats');
    mkdirSync(this.sessionsDir, { recursive: true });
    mkdirSync(this.chatsDir, { recursive: true });
    this.loadFromDisk();
  }

  create(input: Partial<TavernSession> = {}): TavernSession {
    const now = new Date().toISOString();
    const id = input.id ?? `session_${Date.now()}`;
    const session: TavernSession = {
      id,
      characterId: input.characterId ?? 'demo-character',
      personaId: input.personaId ?? 'default-user',
      presetId: input.presetId,
      regexProfileId: input.regexProfileId,
      worldbookIds: input.worldbookIds ?? [],
      state: 'idle',
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(id, session);
    this.messages.set(id, []);
    this.persistSession(session);
    this.persistMessages(id);
    return session;
  }

  get(id: string): TavernSession | undefined {
    return this.sessions.get(id);
  }

  update(id: string, patch: Partial<TavernSession>): TavernSession | undefined {
    const current = this.sessions.get(id);
    if (!current) return undefined;
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    this.sessions.set(id, next);
    this.persistSession(next);
    return next;
  }

  appendMessage(sessionId: string, message: ChatMessage): ChatMessage[] {
    const messages = this.messages.get(sessionId) ?? [];
    messages.push(message);
    this.messages.set(sessionId, messages);
    this.persistMessages(sessionId);
    return messages;
  }

  replaceMessages(sessionId: string, messages: ChatMessage[]): ChatMessage[] {
    this.messages.set(sessionId, messages);
    this.persistMessages(sessionId);
    this.update(sessionId, {});
    return messages;
  }

  removeLastAssistantMessage(sessionId: string): ChatMessage | undefined {
    const messages = [...(this.messages.get(sessionId) ?? [])];
    const index = findLastIndex(messages, (message) => message.role === 'assistant');
    if (index < 0) return undefined;
    const [removed] = messages.splice(index, 1);
    this.replaceMessages(sessionId, messages);
    return removed;
  }

  rollbackLastExchange(sessionId: string): ChatMessage[] {
    const messages = [...(this.messages.get(sessionId) ?? [])];
    if (messages.length === 0) return messages;

    const lastAssistantIndex = findLastIndex(messages, (message) => message.role === 'assistant');
    if (lastAssistantIndex >= 0) {
      messages.splice(lastAssistantIndex, 1);
    }

    const lastUserIndex = findLastIndex(messages, (message) => message.role === 'user');
    if (lastUserIndex >= 0) {
      messages.splice(lastUserIndex, 1);
    }

    return this.replaceMessages(sessionId, messages);
  }

  listMessages(sessionId: string): ChatMessage[] {
    return this.messages.get(sessionId) ?? [];
  }

  list(): SessionSummary[] {
    return [...this.sessions.values()]
      .map((session) => {
        const messages = this.listMessages(session.id);
        const lastMessage = messages.at(-1);
        const firstUser = messages.find((message) => message.role === 'user');
        return {
          ...session,
          title: titleFromMessage(firstUser?.content) || `${session.characterId} 的新会话`,
          messageCount: messages.length,
          lastMessageAt: lastMessage?.createdAt ?? session.updatedAt,
          preview: previewFromMessage(lastMessage?.content),
        };
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  private loadFromDisk() {
    if (!existsSync(this.sessionsDir)) return;
    for (const file of readdirSync(this.sessionsDir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const session = JSON.parse(readFileSync(path.join(this.sessionsDir, file), 'utf8')) as TavernSession;
        this.sessions.set(session.id, session);
        const chatPath = this.chatPath(session.id);
        const messages = existsSync(chatPath)
          ? JSON.parse(readFileSync(chatPath, 'utf8')) as ChatMessage[]
          : [];
        this.messages.set(session.id, Array.isArray(messages) ? messages : []);
      } catch {
        // Ignore malformed session files; migration/reporting will handle these later.
      }
    }
  }

  private persistSession(session: TavernSession) {
    writeFileSync(this.sessionPath(session.id), `${JSON.stringify(session, null, 2)}\n`, 'utf8');
  }

  private persistMessages(sessionId: string) {
    writeFileSync(this.chatPath(sessionId), `${JSON.stringify(this.messages.get(sessionId) ?? [], null, 2)}\n`, 'utf8');
  }

  private sessionPath(sessionId: string) {
    return path.join(this.sessionsDir, `${sessionId}.json`);
  }

  private chatPath(sessionId: string) {
    return path.join(this.chatsDir, `${sessionId}.json`);
  }
}

function titleFromMessage(content = '') {
  return content.replace(/\s+/g, ' ').trim().slice(0, 28);
}

function previewFromMessage(content = '') {
  return content.replace(/\s+/g, ' ').trim().slice(0, 70);
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (predicate(items[index])) return index;
  }
  return -1;
}
