// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the changes in tests: a feed told by hand, the marks over a workspace's services, the timers of a stream
 * moved by the test, and a reader of its events.
 */
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, vi } from 'vitest';
import { ChangesService } from '../src/application/changes.ts';
import type { ChangeFeed } from '../src/application/ports.ts';
import { NodeSecrets } from '../src/infrastructure/secrets.ts';
import type { Services } from '../src/interface/services.ts';

/** A feed told by hand. */
export class MemoryFeed implements ChangeFeed {
  readonly #closing = new AbortController();
  readonly #hearers = new EventEmitter<Record<string, []>>();

  /** Aborted by `end`. */
  get closing(): AbortSignal {
    return this.#closing.signal;
  }

  /** How many hear it now. */
  get followers(): number {
    return this.#hearers.eventNames().reduce((sum, workspace) => sum + this.#hearers.listenerCount(workspace), 0);
  }

  /** Call `heard` whenever the workspace is told, until the function given back is called. */
  hear(workspace: string, heard: () => void): () => void {
    this.#hearers.on(workspace, heard);
    return () => this.#hearers.off(workspace, heard);
  }

  /** Something changed in the workspace. */
  tell(workspace: string): void {
    this.#hearers.emit(workspace);
  }

  /** The server is closing. */
  end(): void {
    this.#closing.abort();
  }
}

/** The marks over these services, and the feed that tells them. */
export function followedOver(
  over: Pick<Services, 'workspace' | 'plan' | 'settings' | 'team' | 'connections' | 'agentKeys'>,
  feed = new MemoryFeed(),
): { readonly changes: ChangesService; readonly feed: MemoryFeed } {
  const { workspace, plan: plans, settings, team, connections, agentKeys } = over;
  const clock = { today: () => '2026-12-03' };
  const told = { clock, feed, secrets: new NodeSecrets() };
  const sources = { workspace, plans, settings, team, connections, agentKeys, ...told };
  return { changes: new ChangesService(sources), feed };
}

/** Every test of the file that calls this moves the timers of its streams itself; they go on by themselves after it. */
export function movesStreamTimers(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/** The fields of an event of a stream, by name. */
type Fields = Readonly<Record<string, string>>;

/** The two halves of an event's mark: the access and what is seen. */
export function halves(event: Fields | null): string[] {
  return (event?.['id'] ?? '').split('.');
}

/** The fields these lines carry; a line without a value carries none. */
function fieldsOf(lines: readonly string[]): Fields {
  return Object.fromEntries(
    lines.flatMap((line): [string, string][] => {
      const at = line.indexOf(': ');
      return at < 0 ? [] : [[line.slice(0, at), line.slice(at + 2)]];
    }),
  );
}

/** Reads a stream of Server-Sent Events, one at a time. */
export class EventReader {
  readonly #reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  readonly #decoder = new TextDecoder();
  #text = '';

  /** Over this answer's body. */
  constructor(answer: Response) {
    this.#reader = answer.body?.getReader();
  }

  /** The next event's fields, past the blocks that carry no event; null once the stream is over. */
  async next(): Promise<Fields | null> {
    for (;;) {
      const end = this.#text.indexOf('\n\n');
      if (end >= 0) {
        const lines = this.#text.slice(0, end).split('\n');
        this.#text = this.#text.slice(end + 2);
        const fields = fieldsOf(lines);
        if ('event' in fields) return fields;
      } else {
        const part = await this.#reader?.read();
        if (part?.value === undefined) return null;
        this.#text += this.#decoder.decode(part.value, { stream: true });
      }
    }
  }

  /** Leave the stream, as a closed tab does. */
  async leave(): Promise<void> {
    await this.#reader?.cancel();
  }
}
