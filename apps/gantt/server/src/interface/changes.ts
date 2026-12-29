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
 */
import type { Hono } from 'hono';
import { streamSSE, type SSEStreamingApi } from 'hono/streaming';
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

/** Send the person's marks until `stop`: the first as `now` to one who holds none, any other as `changed`. */
async function sendMarks(c: Ctx, stream: SSEStreamingApi, stop: AbortSignal): Promise<void> {
  const services = servicesIn(c);
  const held = c.req.header('Last-Event-ID') ?? null;
  let event = held === null ? 'now' : 'changed';
  const follower = { rights: () => rightsNow(c, services), email: askerIn(c, services).email, held };
  for await (const mark of services.changes.marks(follower, stop)) {
    await stream.writeSSE(mark === null ? { event: 'gone', data: 'gone' } : { event, id: mark, data: mark });
    event = 'changed';
  }
}

/** The stream kept alive and sent the marks until the browser leaves or its time is over. */
async function kept(c: Ctx, stream: SSEStreamingApi, services: Services): Promise<void> {
  const stop = new AbortController();
  const end = (): void => {
    stop.abort();
  };
  stream.onAbort(end);
  const life = setTimeout(end, LIFE_MS);
  const beat = setInterval(() => {
    void stream.writeSSE({ event: 'beat', data: 'beat' });
  }, BEAT_MS);
  try {
    await stream.write(`retry: ${String(RETRY_MS)}\n\n`);
    await sendMarks(c, stream, stop.signal);
  } catch (error: unknown) {
    services.reporter.report(error, { source: 'changes', request_id: c.get('requestId') });
  } finally {
    clearTimeout(life);
    clearInterval(beat);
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
