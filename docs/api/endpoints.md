# Gateway API

## Health and Security

- `GET /api/health`
- `GET /api/security`
- `GET /api/settings/memory-policy`
- `PUT /api/settings/memory-policy`

The memory policy is persisted to `data/settings/memory-policy.json`. Tavern Memory is enabled by default; oh-my-pi memory retention is opt-in so sensitive RP story state is not sent to external Agent memory unless explicitly allowed.

Policy fields:

- `tavernMemoryEnabled`: enables local `data/memory/{sessionId}` updates and prompt injection.
- `ohMyPiMemoryEnabled`: enables runtime `recallMemory` and allows opt-in runtime retention paths.
- `allowRpMemoryToOhMyPi`: allows compact RP turn summaries to be retained by the runtime.
- `retainUserPreferencesToOhMyPi`: allows preference-like user instructions to be retained by the runtime.

## Assets

- `GET /api/characters`
- `GET /api/characters/:id`
- `PUT /api/characters/:id`
- `POST /api/characters/import`
- `GET /api/presets`
- `GET /api/presets/:id`
- `PUT /api/presets/:id`
- `PATCH /api/presets/:id/entries/:entryId`
- `GET /api/worldbooks`
- `GET /api/worldbooks/:id`
- `PUT /api/worldbooks/:id`
- `PATCH /api/worldbooks/:id/entries/:uid`
- `GET /api/regex`
- `GET /api/regex/:id`
- `PUT /api/regex/:id`
- `PATCH /api/regex/:id/rules/:ruleId`
- `POST /api/regex/:id/preview`

Asset writes are persisted to the new `data/` directories:

- `data/characters/{id}.json`
- `data/presets/{id}.json`
- `data/worldbooks/{id}.json`
- `data/regex/{id}.json`

When the same ID exists in both legacy AIRP and local `data/`, the local `data/` asset wins. This lets the Gateway use old assets as a read-only fallback while edited assets become first-class local Tavern assets.

Entry/rule toggle endpoints mutate the local copy. If the target asset only exists in legacy AIRP, the Gateway loads it, applies the change, and writes a normalized copy under `data/`.

`POST /api/characters/import` accepts one of:

- `{ "filename": "card.json", "text": "..." }`
- `{ "filename": "card.png", "pngBase64": "data:image/png;base64,..." }`
- `{ "id": "optional-id", "json": { ... } }`
- `{ "id": "optional-id", "character": { ... } }`

The Gateway normalizes the imported SillyTavern character card and writes it to `data/characters/{id}.json`. Import payloads are capped by `AGENT_TAVERN_MAX_CHARACTER_IMPORT_BYTES` and return HTTP `413` when they exceed the configured limit.

## Sessions

- `POST /api/sessions`
- `GET /api/sessions`
- `GET /api/sessions/:id`
- `POST /api/sessions/:id/messages`
- `POST /api/sessions/:id/reroll`
- `POST /api/sessions/:id/rollback`
- `POST /api/sessions/:id/continue`
- `GET /api/sessions/:id/context`
- `GET /api/sessions/:id/worldbooks`
- `GET /api/sessions/:id/events` WebSocket event stream
- `GET /api/sessions/:id/events/sse` Server-Sent Events fallback stream

`/events/sse` replays the latest persisted session events first, then streams new `TavernEvent` objects as named SSE events with JSON payloads. It also sends heartbeat comments every 25 seconds so proxies do not silently close idle RP sessions.

## Variables

- `GET /api/sessions/:id/variables`
- `PUT /api/sessions/:id/variables`

Variables are persisted to `data/variables/{sessionId}.json`. New sessions inherit legacy character variables when no session variable file exists.

## Memory

- `GET /api/sessions/:id/memory/:file`
- `PUT /api/sessions/:id/memory/:file`

Supported memory files:

- `project.md`
- `reference.md`
- `feedback.md`
- `user.md`
- `story_plan.md`
- `relations.md`
- `events.md`
- `goals.md`
- `worldbook-index.json`

Memory files are persisted to `data/memory/{sessionId}/`.

When oh-my-pi memory is enabled, recalled runtime memory is appended to the prompt reference block. Runtime retain/recall support is optional per adapter; fake mode keeps an in-memory test store, RPC mode calls `memory.retain` / `memory.recall`, and SDK mode calls matching methods when the SDK exposes them.
