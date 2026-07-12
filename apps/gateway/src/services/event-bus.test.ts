import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventBus } from './event-bus.js';

function tempDataRoot() {
  return mkdtempSync(path.join(tmpdir(), 'agent-tavern-events-'));
}

describe('EventBus', () => {
  it('persists session-scoped event history and reloads it', () => {
    const dataRoot = tempDataRoot();
    try {
      const bus = new EventBus(dataRoot);
      bus.emit('s1', { type: 'session_created', sessionId: 's1' });
      bus.emit('s1', {
        type: 'agent_done',
        sessionId: 's1',
        messageId: 'm1',
        content: 'done',
      });

      const eventFile = path.join(dataRoot, 'events', 's1.json');
      expect(existsSync(eventFile)).toBe(true);
      expect(JSON.parse(readFileSync(eventFile, 'utf8'))).toHaveLength(2);

      const reloaded = new EventBus(dataRoot);
      expect(reloaded.list('s1').map((event) => event.type)).toEqual(['session_created', 'agent_done']);
    } finally {
      rmSync(dataRoot, { recursive: true, force: true });
    }
  });

  it('keeps only the latest 200 events per session', () => {
    const dataRoot = tempDataRoot();
    try {
      const bus = new EventBus(dataRoot);
      for (let index = 0; index < 205; index += 1) {
        bus.emit('s1', {
          type: 'message_delta',
          sessionId: 's1',
          delta: String(index),
        });
      }

      const events = bus.list('s1');
      expect(events).toHaveLength(200);
      expect(events[0]).toMatchObject({ type: 'message_delta', delta: '5' });
      expect(events.at(-1)).toMatchObject({ type: 'message_delta', delta: '204' });
    } finally {
      rmSync(dataRoot, { recursive: true, force: true });
    }
  });

  it('notifies subscribers and stops after unsubscribe', () => {
    const dataRoot = tempDataRoot();
    try {
      const bus = new EventBus(dataRoot);
      const received: string[] = [];
      const unsubscribe = bus.subscribe('s1', (event) => received.push(event.type));

      bus.emit('s1', { type: 'agent_start', sessionId: 's1', model: 'fake' });
      unsubscribe();
      bus.emit('s1', { type: 'agent_done', sessionId: 's1', messageId: 'm1', content: 'done' });

      expect(received).toEqual(['agent_start']);
    } finally {
      rmSync(dataRoot, { recursive: true, force: true });
    }
  });

  it('redacts sensitive tool payloads before persistence and delivery', () => {
    const dataRoot = tempDataRoot();
    try {
      const bus = new EventBus(dataRoot);
      const received: unknown[] = [];
      bus.subscribe('s1', (event) => received.push(event));

      bus.emit('s1', {
        type: 'tool_execution_start',
        sessionId: 's1',
        toolName: 'fetch',
        input: {
          authorization: 'Bearer secret-token-1234567890',
          nested: {
            apiKey: 'sk-this-should-not-survive-123456',
            prompt: '剧情正文应该保留。',
          },
        },
      });

      const eventFile = path.join(dataRoot, 'events', 's1.json');
      const persisted = readFileSync(eventFile, 'utf8');
      expect(persisted).not.toContain('secret-token-1234567890');
      expect(persisted).not.toContain('sk-this-should-not-survive');
      expect(persisted).toContain('剧情正文应该保留。');
      expect(received[0]).toMatchObject({
        type: 'tool_execution_start',
        input: {
          authorization: '[redacted]',
          nested: {
            apiKey: '[redacted]',
            prompt: '剧情正文应该保留。',
          },
        },
      });
    } finally {
      rmSync(dataRoot, { recursive: true, force: true });
    }
  });
});
