import { createFakeAgentSession } from './fake-agent.js';
import { createOhMyPiAgentSession } from './oh-my-pi-agent.js';
import { createRpcAgentSession } from './rpc-agent.js';
import type { AgentRuntimeMode, AgentRuntimeOptions, AgentSessionLike } from './types.js';

export function createAgentSession(sessionId: string, options: AgentRuntimeOptions = {}): AgentSessionLike {
  const mode = options.mode ?? runtimeModeFromEnv();
  if (mode === 'oh-my-pi') {
    return createOhMyPiAgentSession(sessionId, options.ohMyPiConfig ?? {});
  }
  if (mode === 'rpc') {
    const endpoint = options.rpcEndpoint ?? process.env.OH_MY_PI_RPC_ENDPOINT;
    if (!endpoint) {
      throw new Error('OH_MY_PI_RPC_ENDPOINT is required when AGENT_TAVERN_RUNTIME=rpc');
    }
    return createRpcAgentSession(sessionId, endpoint);
  }
  return createFakeAgentSession(sessionId);
}

export function runtimeModeFromEnv(): AgentRuntimeMode {
  const value = process.env.AGENT_TAVERN_RUNTIME;
  if (value === 'oh-my-pi' || value === 'rpc' || value === 'fake') return value;
  return 'fake';
}
