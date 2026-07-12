import type { CompiledPrompt } from './types.js';

export type TavernEvent =
  | { type: 'session_created'; sessionId: string }
  | { type: 'prompt_compiled'; sessionId: string; summary: CompiledPrompt['summary'] }
  | { type: 'worldbook_activated'; sessionId: string; entries: unknown[] }
  | { type: 'regex_applied'; sessionId: string; stage: string; ruleName: string; beforeHash: string; afterHash: string; skipped?: boolean; reason?: string }
  | { type: 'agent_start'; sessionId: string; model?: string }
  | { type: 'message_delta'; sessionId: string; delta: string }
  | { type: 'tool_execution_start'; sessionId: string; toolName: string; input?: unknown }
  | { type: 'tool_execution_result'; sessionId: string; toolName: string; result?: unknown; error?: string }
  | { type: 'subagent_start'; sessionId: string; subagentId: string; task: string }
  | { type: 'subagent_done'; sessionId: string; subagentId: string; result: unknown }
  | { type: 'mvu_updated'; sessionId: string; changes: unknown[] }
  | { type: 'memory_updated'; sessionId: string; files: string[] }
  | { type: 'agent_done'; sessionId: string; messageId: string; content: string }
  | { type: 'agent_error'; sessionId: string; error: string };
