import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAgentSession, createRpcAgentSession, normalizeRuntimeEvent, runtimeModeFromEnv } from './index.js';

describe('agent runtime adapters', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('normalizes common oh-my-pi/RPC runtime events into TavernEvent', () => {
    expect(normalizeRuntimeEvent('s1', { event: 'start', model: 'test-model' })).toEqual({
      type: 'agent_start',
      sessionId: 's1',
      model: 'test-model',
    });

    expect(normalizeRuntimeEvent('s1', { type: 'message_update', content: 'hello' })).toEqual({
      type: 'message_delta',
      sessionId: 's1',
      delta: 'hello',
    });

    expect(normalizeRuntimeEvent('s1', { type: 'tool_start', name: 'memory.read', input: { file: 'project.md' } })).toEqual({
      type: 'tool_execution_start',
      sessionId: 's1',
      toolName: 'memory.read',
      input: { file: 'project.md' },
    });

    expect(normalizeRuntimeEvent('s1', { type: 'complete', text: 'done', messageId: 'm1' })).toEqual({
      type: 'agent_done',
      sessionId: 's1',
      messageId: 'm1',
      content: 'done',
    });
  });

  it('selects fake runtime by default and validates rpc configuration', () => {
    vi.stubEnv('AGENT_TAVERN_RUNTIME', '');
    expect(runtimeModeFromEnv()).toBe('fake');
    expect(createAgentSession('s1')).toBeDefined();

    vi.stubEnv('AGENT_TAVERN_RUNTIME', 'rpc');
    vi.stubEnv('OH_MY_PI_RPC_ENDPOINT', '');
    expect(runtimeModeFromEnv()).toBe('rpc');
    expect(() => createAgentSession('s2')).toThrow('OH_MY_PI_RPC_ENDPOINT');
  });

  it('keeps a retain/recall memory contract available for runtime adapters', async () => {
    const session = createAgentSession('s1', { mode: 'fake' });
    await session.retainMemory?.({
      scope: 'user_preference',
      content: '用户喜欢紧凑的输出。',
    });

    await session.retainMemory?.({
      scope: 'rp',
      content: '角色承诺下次去图书馆。',
    });

    await expect(session.recallMemory?.({ scope: 'user_preference', query: '紧凑', limit: 3 })).resolves.toEqual([
      expect.objectContaining({ scope: 'user_preference', content: '用户喜欢紧凑的输出。' }),
    ]);
  });

  it('maps runtime memory calls to RPC methods', async () => {
    const calls: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      calls.push(JSON.parse(String(init?.body)));
      const lastCall = calls.at(-1) as { method?: string };
      return new Response(JSON.stringify({
        result: lastCall.method === 'memory.recall' ? [{ scope: 'rp', content: 'remembered' }] : { ok: true },
      }), { headers: { 'Content-Type': 'application/json' } });
    }));

    const session = createRpcAgentSession('s-rpc', 'http://localhost/jsonrpc');
    await session.retainMemory?.({ scope: 'rp', content: 'turn summary' });
    await expect(session.recallMemory?.({ query: 'turn', limit: 1 })).resolves.toEqual([
      { scope: 'rp', content: 'remembered' },
    ]);

    expect(calls).toEqual([
      expect.objectContaining({
        method: 'memory.retain',
        params: expect.objectContaining({
          sessionId: 's-rpc',
          record: expect.objectContaining({ scope: 'rp', content: 'turn summary' }),
        }),
      }),
      expect.objectContaining({
        method: 'memory.recall',
        params: expect.objectContaining({
          sessionId: 's-rpc',
          query: expect.objectContaining({ query: 'turn', limit: 1 }),
        }),
      }),
    ]);
  });
});
