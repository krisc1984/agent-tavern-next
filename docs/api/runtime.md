# Agent Runtime

`packages/agent-runtime` provides a small adapter layer so the Gateway can run with fake, RPC, or oh-my-pi SDK backed sessions through the same interface.

## Interface

```ts
type AgentSessionLike = {
  prompt(input: string): Promise<string>;
  subscribe(handler: (event: TavernEvent) => void): () => void;
  retainMemory?(record: AgentMemoryRecord): Promise<void>;
  recallMemory?(query: AgentMemoryQuery): Promise<unknown[]>;
};
```

The Gateway calls `createAgentSession(sessionId)` and subscribes to normalized `TavernEvent` objects.

## Modes

### fake

Default mode. It emits:

- `agent_start`
- `message_delta`
- `agent_done`

Use this for local UI / compatibility development:

```powershell
$env:AGENT_TAVERN_RUNTIME='fake'
pnpm dev
```

### rpc

Uses JSON-RPC over HTTP:

```powershell
$env:AGENT_TAVERN_RUNTIME='rpc'
$env:OH_MY_PI_RPC_ENDPOINT='http://127.0.0.1:9000/jsonrpc'
pnpm dev
```

The adapter sends:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "prompt",
  "params": {
    "sessionId": "session_...",
    "input": "..."
  }
}
```

The RPC result may be a string or an object:

```json
{
  "content": "assistant text",
  "events": [
    { "type": "message_delta", "delta": "assistant text" }
  ]
}
```

When oh-my-pi memory is enabled in the Gateway memory policy, the RPC adapter also uses:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "memory.retain",
  "params": {
    "sessionId": "session_...",
    "record": {
      "scope": "user_preference",
      "content": "..."
    }
  }
}
```

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "memory.recall",
  "params": {
    "sessionId": "session_...",
    "query": {
      "query": "...",
      "limit": 5
    }
  }
}
```

### oh-my-pi

Uses dynamic import so development can continue without the SDK installed:

```powershell
pnpm add @oh-my-pi/pi-coding-agent --filter @agent-tavern/agent-runtime
$env:AGENT_TAVERN_RUNTIME='oh-my-pi'
pnpm dev
```

The adapter expects the SDK module to expose `createAgentSession(config)` and the returned session to expose:

- `prompt(input)`
- `subscribe(handler)`

Memory support is optional. If the SDK session exposes `retainMemory(record)` / `recallMemory(query)` or `retain(record)` / `recall(query)`, the adapter forwards Gateway memory policy calls into those methods. If those methods are absent, runtime memory is skipped while Tavern Memory continues locally.

Raw SDK events are normalized through `normalizeRuntimeEvent(...)`.

## Memory Boundary

Tavern Memory and oh-my-pi memory are deliberately separated:

- Tavern Memory writes RP state, variables, relations, events, and goals to `data/memory/{sessionId}`.
- oh-my-pi memory is opt-in through `GET/PUT /api/settings/memory-policy`.
- `ohMyPiMemoryEnabled` allows recall from the Agent runtime and injects recalled entries into the prompt reference block.
- `allowRpMemoryToOhMyPi` allows compact RP turn summaries to be retained externally.
- `retainUserPreferencesToOhMyPi` allows preference-like user instructions to be retained externally.

The default policy keeps all RP story memory local and sends nothing to oh-my-pi memory.

## Normalized Events

The runtime layer maps common oh-my-pi/RPC style event names into:

- `agent_start`
- `message_delta`
- `tool_execution_start`
- `tool_execution_result`
- `agent_done`
- `agent_error`

Unknown runtime events are ignored until an explicit mapping is added.

## Regex Pipeline

The Gateway applies enabled regex rules in the following observable stages:

- `input_pre` before the user message is appended.
- `history_pre` to the chat history passed into prompt assembly, without mutating persisted chat records.
- `prompt_pre` after prompt assembly and before the runtime prompt is emitted.
- `output_pre_mvu` before MVU extraction.
- `output_post_mvu` before the assistant message is persisted.
- `render` for preview/render-only transformations.

Every applied or safely skipped rule emits `regex_applied` with before/after hashes. Rules whose replacement contains dangerous HTML/JS markers are skipped by the runtime and surfaced with `skipped: true`.

## Event Streaming

The Gateway exposes two session-scoped event transports:

- `GET /api/sessions/:id/events` for WebSocket clients.
- `GET /api/sessions/:id/events/sse` for HTTP/SSE clients and integrations that cannot keep a WebSocket open.

Both transports replay the latest persisted events for the session before forwarding new runtime events. SSE payloads use the event type as the SSE `event:` name and the normalized `TavernEvent` JSON as `data:`.
