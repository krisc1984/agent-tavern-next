# RP Security Policy

The Gateway runs RP sessions in a restricted mode by default.

## Data Root

All Gateway-owned mutable files are constrained to:

```text
data/
```

Storage helpers resolve paths through `resolveDataPath(...)`, which rejects unsafe path segments and prevents escaping the data root.

The current path guard rejects:

- `.` and `..`
- path separators inside a storage segment
- characters outside letters, numbers, `_`, `.`, and `-`

This keeps session, memory, variable, event, and local asset writes inside the Gateway-owned `data/` tree.

## Default Tool Allowlist

RP sessions expose only the normalized capabilities needed by the tavern workflow:

- `llm.prompt`
- `memory.read`
- `memory.write`
- `variables.read`
- `variables.write`
- `worldbook.read`
- `regex.apply`
- `event.stream`

Any future real oh-my-pi adapter should map its native tools into this allowlist and deny unlisted tools by default.

## Endpoints

- `GET /api/security` returns the active RP security policy.
- `GET /api/health` includes the same policy summary for startup diagnostics.
- `GET /api/sessions/:id/context` includes the policy beside prompt/context inspection data.

## Import Size Limits

Character-card imports are limited by `AGENT_TAVERN_MAX_CHARACTER_IMPORT_BYTES` and default to 8 MiB. JSON imports are measured as UTF-8 bytes; PNG imports are measured from the decoded base64 payload estimate. Oversized imports return HTTP `413` before parsing.

## Event Redaction

Session events are sanitized before they are persisted to `data/events/{sessionId}.json` or delivered through WebSocket/SSE.

The sanitizer redacts sensitive keys such as:

- `apiKey`
- `accessToken`
- `refreshToken`
- `authorization`
- `cookie`
- `password`
- `secret`
- `credential`
- `privateKey`

It also scans string values for common token patterns, including `Bearer ...`, `sk-...`, and inline `token=...` / `password=...` style payloads.

Narrative text fields such as assistant `content`, streaming `delta`, and human-readable `error` are preserved so RP history and debugging remain useful while tool payload secrets stay out of logs.
