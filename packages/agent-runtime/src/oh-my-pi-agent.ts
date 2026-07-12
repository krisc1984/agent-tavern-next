import type { AgentEventHandler, AgentSessionLike } from './types.js';
import { normalizeRuntimeEvent } from './types.js';

type OhMyPiModule = {
  createAgentSession?: (config?: Record<string, unknown>) => Promise<unknown> | unknown;
};

type OhMyPiSession = {
  prompt?: (input: string) => Promise<unknown> | unknown;
  subscribe?: (handler: (event: unknown) => void) => (() => void) | void;
  retainMemory?: (record: unknown) => Promise<unknown> | unknown;
  retain?: (record: unknown) => Promise<unknown> | unknown;
  recallMemory?: (query: unknown) => Promise<unknown> | unknown;
  recall?: (query: unknown) => Promise<unknown> | unknown;
};

const dynamicImport = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<unknown>;

export function createOhMyPiAgentSession(sessionId: string, config: Record<string, unknown> = {}): AgentSessionLike {
  const handlers = new Set<AgentEventHandler>();
  let sessionPromise: Promise<OhMyPiSession> | undefined;
  let unsubscribe: (() => void) | undefined;

  const emit = (event: unknown) => {
    const normalized = normalizeRuntimeEvent(sessionId, event);
    if (!normalized) return;
    for (const handler of handlers) handler(normalized);
  };

  async function getSession() {
    sessionPromise ??= (async () => {
      const module = await dynamicImport('@oh-my-pi/pi-coding-agent') as OhMyPiModule;
      if (typeof module.createAgentSession !== 'function') {
        throw new Error('@oh-my-pi/pi-coding-agent does not expose createAgentSession');
      }
      const session = await module.createAgentSession({ ...config, sessionId }) as OhMyPiSession;
      if (typeof session.subscribe === 'function') {
        const maybeUnsubscribe = session.subscribe((event) => emit(event));
        if (typeof maybeUnsubscribe === 'function') unsubscribe = maybeUnsubscribe;
      }
      return session;
    })();
    return sessionPromise;
  }

  return {
    subscribe(handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
        if (handlers.size === 0) {
          unsubscribe?.();
          unsubscribe = undefined;
        }
      };
    },
    async prompt(input) {
      emit({ type: 'agent_start', model: 'oh-my-pi' });
      const session = await getSession();
      if (typeof session.prompt !== 'function') {
        throw new Error('oh-my-pi session does not expose prompt()');
      }
      const result = await session.prompt(input);
      const content = typeof result === 'string'
        ? result
        : result && typeof result === 'object' && typeof (result as Record<string, unknown>).content === 'string'
          ? (result as Record<string, string>).content
          : '';
      if (content) emit({ type: 'agent_done', messageId: `msg_${Date.now()}`, content });
      return content;
    },
    async retainMemory(record) {
      const session = await getSession();
      const retain = session.retainMemory ?? session.retain;
      if (typeof retain !== 'function') return;
      emit({ type: 'tool_execution_start', toolName: 'memory.retain', input: { scope: record.scope, metadata: record.metadata } });
      await retain.call(session, record);
      emit({ type: 'tool_execution_result', toolName: 'memory.retain', result: { scope: record.scope } });
    },
    async recallMemory(query) {
      const session = await getSession();
      const recall = session.recallMemory ?? session.recall;
      if (typeof recall !== 'function') return [];
      emit({ type: 'tool_execution_start', toolName: 'memory.recall', input: { scope: query.scope, limit: query.limit } });
      const result = await recall.call(session, query);
      const memories = Array.isArray(result) ? result : [];
      emit({ type: 'tool_execution_result', toolName: 'memory.recall', result: { count: memories.length } });
      return memories;
    },
  };
}
