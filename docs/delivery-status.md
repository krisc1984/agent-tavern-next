# Agent Tavern Delivery Status

Generated: 2026-07-12

This document maps `D:\codebaby\omp\Agent酒馆开发任务计划.md` to the current implementation in `agent-tavern-next`.

## Completion Summary

| Milestone | Status | Evidence |
|---|---|---|
| M0 Project initialization | Complete | Monorepo workspace, `apps/*`, `packages/*`, `data/*`, `docs/*`, TypeScript/Vitest/ESLint tooling, and `pnpm dev` startup scripts exist. |
| M1 SillyTavern compatibility | Complete | `packages/st-compat` parses character cards, PNG chara chunks, presets, worldbooks, regex profiles, and exports compatible JSON. |
| M2 Prompt pipeline | Complete | `packages/prompt-engine` assembles prompt blocks, macro/variable inputs, memory blocks, worldbook activation, regex traces, and MVU updates through Gateway integration. |
| M3 oh-my-pi Gateway | Complete | Fastify Gateway exposes session APIs, WebSocket/SSE events, fake/RPC/oh-my-pi runtime adapters, permission policy, and runtime memory retain/recall hooks. |
| M4 React MVP | Complete | RP UI supports character/history sidebar, conversation controls, streaming/event panels, Context Inspector, worldbook/regex previews, memory manager, and settings. |
| M5 Asset management | Complete | Characters, presets, worldbooks, and regex assets have read/write APIs and UI management flows, including JSON/PNG character import, avatar display, and a character-side relations panel entry. |
| M6 Tavern Memory | Complete | Local memory files, automatic turn updates, relations/events/goals extraction, MVU variables, policy UI, and opt-in oh-my-pi memory boundary are implemented. |
| M7 Migration tooling | Complete | AIRP migration dry-run/write supports characters, presets, worldbooks, regex, variables, assets, reports, integration tests, and conflict-safe writes. |
| M8 Stabilization | Complete | Typecheck/build/test gates pass; security policy, import limits, event redaction, docs, `.env.example`, startup scripts, and startup smoke test are in place. |

## Verification Commands

Latest verified commands:

```powershell
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm migrate:airp
```

Latest `pnpm migrate:airp` result:

```text
AIRP migration dry-run complete.
Parsed/copied: characters=6, presets=66, worldbooks=13, regex=18, variables=6, assets=4, errors=0
```

## Startup Smoke Test

`pnpm dev` was smoke-tested with:

- Gateway health: `GET http://127.0.0.1:8787/api/health` returned `{ ok: true, service: "agent-tavern-gateway" }`.
- Web app: Vite served the app successfully. On the test machine, `5173` was already occupied, so Vite selected `http://127.0.0.1:5174/`.

README now documents that Vite may choose the next available port.

## Runtime Boundary

The project includes three runtime modes:

- `fake`: fully local development runtime.
- `rpc`: JSON-RPC integration runtime with `prompt`, `memory.retain`, and `memory.recall` methods.
- `oh-my-pi`: SDK runtime using optional peer `@oh-my-pi/pi-coding-agent`, dynamically imported at runtime.

The oh-my-pi SDK package is declared as an optional peer dependency of `@agent-tavern/agent-runtime`. This keeps normal fake/RPC development installs lightweight while still documenting the production SDK contract. The adapter expects SDK sessions to expose `prompt`, `subscribe`, and optionally `retainMemory` / `recallMemory` or `retain` / `recall`.

## Security Boundary

Default behavior keeps RP story state local:

- Gateway writes are guarded inside `data/`.
- RP tool policy is deny-by-default with a small allowlist.
- Character imports have an 8 MiB default payload limit.
- Event logs are sanitized before persistence and stream delivery.
- oh-my-pi memory is opt-in through `GET/PUT /api/settings/memory-policy`.

## Remaining Production Note

All development-plan tasks are implemented and verified against the local fake/RPC-compatible stack. A real production deployment should still run an environment-specific end-to-end test against the exact installed oh-my-pi SDK/provider configuration because SDK event payloads and model/provider credentials are external to this repository.
