import type { TavernEvent } from '@agent-tavern/shared';

export type AgentEventHandler = (event: TavernEvent) => void;

export type AgentSessionLike = {
  prompt(input: string): Promise<string>;
  subscribe(handler: AgentEventHandler): () => void;
  retainMemory?(record: AgentMemoryRecord): Promise<void>;
  recallMemory?(query: AgentMemoryQuery): Promise<unknown[]>;
};

export type AgentRuntimeMode = 'fake' | 'rpc' | 'oh-my-pi';

export type AgentMemoryRecord = {
  scope: 'rp' | 'user_preference' | 'project';
  content: string;
  metadata?: Record<string, unknown>;
};

export type AgentMemoryQuery = {
  scope?: AgentMemoryRecord['scope'];
  query: string;
  limit?: number;
};

export type AgentRuntimeOptions = {
  mode?: AgentRuntimeMode;
  rpcEndpoint?: string;
  ohMyPiConfig?: Record<string, unknown>;
};

export function normalizeRuntimeEvent(sessionId: string, event: unknown): TavernEvent | undefined {
  if (!event || typeof event !== 'object') return undefined;
  const raw = event as Record<string, unknown>;
  const type = typeof raw.type === 'string' ? raw.type : typeof raw.event === 'string' ? raw.event : '';

  if (type === 'agent_start' || type === 'start') {
    return { type: 'agent_start', sessionId, model: stringValue(raw.model) };
  }
  if (type === 'message_delta' || type === 'delta' || type === 'message_update') {
    return { type: 'message_delta', sessionId, delta: stringValue(raw.delta ?? raw.content ?? raw.text) };
  }
  if (type === 'tool_execution_start' || type === 'tool_start') {
    return { type: 'tool_execution_start', sessionId, toolName: stringValue(raw.toolName ?? raw.name, 'tool'), input: raw.input };
  }
  if (type === 'tool_execution_result' || type === 'tool_done') {
    const error = typeof raw.error === 'string' ? raw.error : undefined;
    return { type: 'tool_execution_result', sessionId, toolName: stringValue(raw.toolName ?? raw.name, 'tool'), result: raw.result, error };
  }
  if (type === 'agent_done' || type === 'done' || type === 'complete') {
    return {
      type: 'agent_done',
      sessionId,
      messageId: stringValue(raw.messageId, `msg_${Date.now()}`),
      content: stringValue(raw.content ?? raw.text),
    };
  }
  if (type === 'agent_error' || type === 'error') {
    return { type: 'agent_error', sessionId, error: stringValue(raw.error ?? raw.message, 'agent error') };
  }
  return undefined;
}

function stringValue(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}
