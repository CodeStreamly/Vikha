// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What changed, told to an open page: `GET /api/changes` is a stream of Server-Sent Events, each only the mark of what
 * the person may see now, never what changed.
 *
 * @remarks
 * A connection that names no mark (`Last-Event-ID`) is told `now` with where the person stands. After that, and on a
 * connection that names one, `changed` comes when the mark is another. The mark is the event's id, which the browser
 * sends back when it connects again, so a change made while it was away is told and nothing is told twice. `beat` comes
 * every {@link BEAT_MS}, with no id, so the page knows the stream is alive. `gone` comes when the person may not follow
 * any more, and the stream ends; it also ends after {@link LIFE_MS} and when the server closes, and the browser
 * connects again through the guards. An error ends it too, reported.
 *
 * A page that does not take its events holds nothing past that end: an event not taken is waited for no longer, and no
 * beat is added while the one before it waits.
 *
 * To a page that asks for it (`?readAt=beat`) the beat carries when the tasks were last read, `2026-12-03T14:05` as the
 * plan writes it, and a pull that brought nothing new is no change. One such beat comes as soon as the moment is known,
 * so a page whose stream was cut, or closed while it was hidden, does not call the tasks stale until the next. A page
 * that does not ask is an older one, left open over this server: each pull is a change to it, as its own way to learn
 * the moment is the plan read again.
 */
import { once } from 'node:events';
import type { Hono } from 'hono';
import { streamSSE, type SSEStreamingApi } from 'hono/streaming';
import type { ChangesService } from '../application/changes.ts';
import type { Bound, Ctx } from './answering.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn, rightsNow } from './rights.ts';
import type { Services } from './services.ts';

/** How often a stream shows it is alive, in milliseconds. */
const BEAT_MS = 25_000;

/** How long a stream lives, in milliseconds: under the five minutes a host may give a request. */
const LIFE_MS = 240_000;

/** How long the browser waits before it connects again, in milliseconds. */
const RETRY_MS = 1000;

/** A stream's beat: sent when asked, and sent by itself as soon as it has a moment to carry. */
class Beat {
  readonly #stream: SSEStreamingApi;
  #readAt: string | null = null;
  #isTaken = true;

  /** The beat of this stream, carrying nothing yet. */
  constructor(stream: SSEStreamingApi) {
    this.#stream = stream;
  }

  /** Send it, with when the tasks were last read where that is known; left out while the one before is not taken. */
  send(): void {
    if (!this.#isTaken) return;
    this.#isTaken = false;
    void this.#stream.writeSSE({ event: 'beat', data: this.#readAt ?? 'beat' }).then(() => {
      this.#isTaken = true;
    });
  }

  /** Carry this moment from now on; the first one is sent at once. */
  carry(readAt: string | null): void {
    const isFirst = this.#readAt === null && readAt !== null;
    this.#readAt = readAt;
    if (isFirst) this.send();
  }
}

/** What a stream is sent through and by: itself, its beat, and what ends it. */
interface Sending {
  readonly stream: SSEStreamingApi;
  readonly beat: Beat;
  readonly stop: AbortSignal;
}

/** Whether the page takes when the tasks were last read from the beat. */
function takesReadAt(c: Ctx): boolean {
  return c.req.query('readAt') === 'beat';
}

/**
 * Tell the browser how long to wait before it connects again, then send the person's marks until `stop`: the first as
 * `now` to one who holds none, any other as `changed`.
 *
 * @remarks
 * Each mark waits until the page takes it, or until `stop`: what is sent by then stays in the stream, before its end.
 */
async function sendMarks(c: Ctx, { stream, beat, stop }: Sending): Promise<void> {
  const stopped: Promise<unknown> = once(stop, 'abort');
  await stream.write(`retry: ${String(RETRY_MS)}\n\n`);
  const services = servicesIn(c);
  const held = c.req.header('Last-Event-ID') ?? null;
  let event = held === null ? 'now' : 'changed';
  const hearing = takesReadAt(c) ? { hearReadAt: beat.carry.bind(beat) } : {};
  const follower = { rights: () => rightsNow(c, services), email: askerIn(c, services).email, held, ...hearing };
  for await (const mark of services.changes.marks(follower, stop)) {
    const told = mark === null ? { event: 'gone', data: 'gone' } : { event, id: mark, data: mark };
    await Promise.race([stream.writeSSE(told), stopped]);
    event = 'changed';
  }
}

/** The stream kept alive and sent the marks until the browser leaves, its time is over or the server closes. */
async function kept(c: Ctx, stream: SSEStreamingApi, services: Services): Promise<void> {
  const stop = new AbortController();
  const end = (): void => {
    stop.abort();
  };
  const changes: ChangesService = servicesIn(c).changes;
  stream.onAbort(end);
  changes.closing.addEventListener('abort', end);
  const life = setTimeout(end, LIFE_MS);
  const beat = new Beat(stream);
  const beating = setInterval(() => {
    beat.send();
  }, BEAT_MS);
  try {
    await sendMarks(c, { stream, beat, stop: stop.signal });
  } catch (error: unknown) {
    services.reporter.report(error, { source: 'changes', request_id: c.get('requestId') });
  } finally {
    changes.closing.removeEventListener('abort', end);
    clearTimeout(life);
    clearInterval(beating);
  }
}

/** `GET /api/changes`, for whoever is in the workspace: what each is told is narrowed to what they see. */
export function changeRoutes(app: Hono<Bound>, services: Services): void {
  app.get('/api/changes', (c) => {
    const answer = streamSSE(c, (stream) => kept(c, stream, services));
    answer.headers.set('Cache-Control', 'no-store');
    answer.headers.set('X-Request-Id', c.get('requestId'));
    return answer;
  });
}
