// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's stream of changes (`GET /api/changes`, `apps/gantt/server/src/interface/changes.ts`) as the
 * page's ChangeStream, over the browser's EventSource.
 *
 * @remarks
 * EventSource connects again by itself after a break, sending the last mark back. It gives up when the answer is no
 * stream (401, 403, a server that is down behind its proxy): its `error` then finds it closed.
 *
 * The address says that the page takes when the tasks were last read from the beat, so the server tells it no change for a
 * pull that brought nothing. A server from before the beat carried it leaves that part of the address unread.
 */
import type { ChangeStream, Told } from '../application/changePorts.ts';

/** The part of an EventSource this adapter uses. */
interface Source {
  readonly readyState: number;
  addEventListener(type: string, listener: (event: { readonly data?: unknown }) => void): void;
  close(): void;
}

/** `EventSource.CLOSED`: the browser will not connect again. */
const CLOSED = 2;

/** A person's mark: their access, a dot, what they see. */
const MARK = /^[^.]+\.[^.]+$/u;

/** What an event with a mark tells; one the page cannot read is a stream lost. */
function toldBy(kind: 'now' | 'changed', mark: unknown): Told {
  return typeof mark === 'string' && MARK.test(mark) ? { kind, mark } : { kind: 'lost' };
}

/** When the tasks were last read, as the plan writes it. */
const READ_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;

/** What a beat tells: with the moment of the last reading where it carries one, else only that the stream is alive. */
function beatBy(carried: unknown): Told {
  return typeof carried === 'string' && READ_AT.test(carried) ? { kind: 'beat', readAt: carried } : { kind: 'beat' };
}

/** The stream of changes, each opening a new EventSource of the browser's. */
export function httpChanges(eventSource: new (path: string) => Source): ChangeStream {
  return {
    open: (hear) => {
      const source = new eventSource('/api/changes?readAt=beat');
      for (const kind of ['now', 'changed'] as const) {
        source.addEventListener(kind, (event) => {
          hear(toldBy(kind, event.data));
        });
      }
      source.addEventListener('beat', (event) => {
        hear(beatBy(event.data));
      });
      source.addEventListener('gone', () => {
        hear({ kind: 'gone' });
      });
      source.addEventListener('error', () => {
        if (source.readyState === CLOSED) hear({ kind: 'lost' });
      });
      return () => {
        source.close();
      };
    },
  };
}
