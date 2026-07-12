import type { TavernEvent } from '@agent-tavern/shared';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

type Listener = (event: TavernEvent) => void;

const sensitiveKeyPattern = /(api[_-]?key|access[_-]?token|refresh[_-]?token|auth(?:orization)?|bearer|cookie|password|passwd|secret|credential|private[_-]?key)/i;
const sensitiveValuePatterns = [
  /\b(sk-[A-Za-z0-9_-]{16,})\b/g,
  /\b(api[_-]?key|token|secret|password)\s*[:=]\s*["']?([^"'\s,;]{8,})/gi,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
];
const redacted = '[redacted]';
const maxUnknownStringLength = 4_000;

export class EventBus {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly events = new Map<string, TavernEvent[]>();
  private readonly eventsDir: string;

  constructor(dataRoot = path.resolve(process.cwd(), 'data')) {
    this.eventsDir = path.join(dataRoot, 'events');
    mkdirSync(this.eventsDir, { recursive: true });
  }

  emit(sessionId: string, event: TavernEvent) {
    const safeEvent = sanitizeTavernEvent(event);
    const history = this.events.get(sessionId) ?? [];
    history.push(safeEvent);
    const nextHistory = history.slice(-200);
    this.events.set(sessionId, nextHistory);
    this.persist(sessionId, nextHistory);
    for (const listener of this.listeners.get(sessionId) ?? []) {
      listener(safeEvent);
    }
  }

  subscribe(sessionId: string, listener: Listener): () => void {
    const listeners = this.listeners.get(sessionId) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(sessionId, listeners);
    return () => listeners.delete(listener);
  }

  list(sessionId: string): TavernEvent[] {
    const current = this.events.get(sessionId);
    if (current) return current;
    const loaded = this.load(sessionId);
    this.events.set(sessionId, loaded);
    return loaded;
  }

  private load(sessionId: string): TavernEvent[] {
    const file = this.eventPath(sessionId);
    if (!existsSync(file)) return [];
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      return Array.isArray(parsed) ? parsed.slice(-200) as TavernEvent[] : [];
    } catch {
      return [];
    }
  }

  private persist(sessionId: string, events: TavernEvent[]) {
    writeFileSync(this.eventPath(sessionId), `${JSON.stringify(events, null, 2)}\n`, 'utf8');
  }

  private eventPath(sessionId: string) {
    return path.join(this.eventsDir, `${sessionId}.json`);
  }
}

export function sanitizeTavernEvent(event: TavernEvent): TavernEvent {
  return sanitizeUnknown(event, { preserveLongText: true }) as TavernEvent;
}

function sanitizeUnknown(value: unknown, options: { preserveLongText?: boolean } = {}, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return sanitizeString(value, options.preserveLongText ? undefined : maxUnknownStringLength);
  }
  if (typeof value !== 'object') return value;
  if (depth > 8) return '[redacted:depth-limit]';
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeUnknown(item, { preserveLongText: false }, depth + 1));
  }

  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (sensitiveKeyPattern.test(key)) {
      output[key] = redacted;
      continue;
    }
    output[key] = sanitizeUnknown(child, {
      preserveLongText: key === 'content' || key === 'delta' || key === 'error',
    }, depth + 1);
  }
  return output;
}

function sanitizeString(value: string, maxLength: number | undefined) {
  let next = value;
  for (const pattern of sensitiveValuePatterns) {
    next = next.replace(pattern, (match, label) => {
      if (typeof label === 'string' && /^(api|token|secret|password)/i.test(label)) {
        return `${label}: ${redacted}`;
      }
      return redacted;
    });
  }
  if (maxLength !== undefined && next.length > maxLength) {
    return `${next.slice(0, maxLength)}…[truncated ${next.length - maxLength} chars]`;
  }
  return next;
}
