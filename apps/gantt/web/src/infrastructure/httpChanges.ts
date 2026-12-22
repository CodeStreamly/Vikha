// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's stream of changes (`GET /api/changes`, `apps/gantt/server/src/interface/changes.ts`) as the
 * page's ChangeStream, over the browser's EventSource.
 *
 * @remarks
 * EventSource connects again by itself after a break, sending the last mark back. It gives up when the answer is no
 * stream (401, 403, a server that is down behind its proxy): its `error` then finds it closed.
 */
import type { ChangeStream, Told } from '../application/changes.ts';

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

/** The stream of changes, each opening a new EventSource of the browser's. */
export function httpChanges(eventSource: new (path: string) => Source): ChangeStream {
  return {
    open: (hear) => {
      const source = new eventSource('/api/changes');
      for (const kind of ['now', 'changed'] as const) {
        source.addEventListener(kind, (event) => {
          hear(toldBy(kind, event.data));
        });
      }
      for (const kind of ['beat', 'gone'] as const) {
        source.addEventListener(kind, () => {
          hear({ kind });
        });
      }
      source.addEventListener('error', () => {
        if (source.readyState === CLOSED) hear({ kind: 'lost' });
      });
      return () => {
        source.close();
      };
    },
  };
}
