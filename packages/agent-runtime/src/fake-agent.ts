import type { TavernEvent } from '@agent-tavern/shared';
import type { AgentEventHandler, AgentMemoryRecord, AgentSessionLike } from './types.js';

export function createFakeAgentSession(sessionId: string): AgentSessionLike {
  const handlers = new Set<AgentEventHandler>();
  const memories: AgentMemoryRecord[] = [];

  const emit = (event: TavernEvent) => {
    for (const handler of handlers) {
      handler(event);
    }
  };

  return {
    subscribe(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    async prompt(input) {
      emit({ type: 'agent_start', sessionId, model: 'fake-agent' });
      const response = `已收到你的输入。我会基于当前角色卡、预设、世界书和记忆继续推进这一轮叙事。\n\n> ${input.slice(0, 180)}`;
      for (const chunk of response.match(/.{1,24}/gs) ?? []) {
        emit({ type: 'message_delta', sessionId, delta: chunk });
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      emit({ type: 'agent_done', sessionId, messageId: `msg_${Date.now()}`, content: response });
      return response;
    },
    async retainMemory(record) {
      memories.push(record);
      emit({ type: 'tool_execution_result', sessionId, toolName: 'memory.retain', result: { scope: record.scope } });
    },
    async recallMemory(query) {
      const normalized = query.query.toLowerCase();
      const matches = memories
        .filter((record) => !query.scope || record.scope === query.scope)
        .filter((record) => !normalized || record.content.toLowerCase().includes(normalized))
        .slice(0, query.limit ?? 5);
      emit({ type: 'tool_execution_result', sessionId, toolName: 'memory.recall', result: { count: matches.length } });
      return matches;
    },
  };
}
