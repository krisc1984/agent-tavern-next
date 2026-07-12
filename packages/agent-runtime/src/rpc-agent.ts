import type { AgentEventHandler, AgentSessionLike } from './types.js';
import { normalizeRuntimeEvent } from './types.js';

type RpcResponse = {
  result?: unknown;
  error?: { message?: string } | string;
};

export function createRpcAgentSession(sessionId: string, endpoint: string): AgentSessionLike {
  const handlers = new Set<AgentEventHandler>();
  let requestId = 0;

  const emit = (event: unknown) => {
    const normalized = normalizeRuntimeEvent(sessionId, event);
    if (!normalized) return;
    for (const handler of handlers) handler(normalized);
  };

  async function rpcCall(method: string, params: Record<string, unknown>) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: ++requestId,
        method,
        params: { sessionId, ...params },
      }),
    });
    const payload = await response.json() as RpcResponse;
    if (payload.error) {
      const message = typeof payload.error === 'string' ? payload.error : payload.error.message ?? 'RPC agent error';
      emit({ type: 'agent_error', error: message });
      throw new Error(message);
    }
    return payload.result;
  }

  return {
    subscribe(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    async prompt(input) {
      emit({ type: 'agent_start', model: 'oh-my-pi-rpc' });
      const rpcResult = await rpcCall('prompt', { input });
      const result = rpcResult && typeof rpcResult === 'object' ? rpcResult as Record<string, unknown> : {};
      const events = Array.isArray(result.events) ? result.events : [];
      for (const event of events) emit(event);
      const content = typeof result.content === 'string' ? result.content : typeof rpcResult === 'string' ? rpcResult : '';
      emit({ type: 'agent_done', content, messageId: `msg_${Date.now()}` });
      return content;
    },
    async retainMemory(record) {
      emit({ type: 'tool_execution_start', toolName: 'memory.retain', input: { scope: record.scope, metadata: record.metadata } });
      await rpcCall('memory.retain', { record });
      emit({ type: 'tool_execution_result', toolName: 'memory.retain', result: { scope: record.scope } });
    },
    async recallMemory(query) {
      emit({ type: 'tool_execution_start', toolName: 'memory.recall', input: { scope: query.scope, limit: query.limit } });
      const result = await rpcCall('memory.recall', { query });
      const memories = Array.isArray(result) ? result : [];
      emit({ type: 'tool_execution_result', toolName: 'memory.recall', result: { count: memories.length } });
      return memories;
    },
  };
}
