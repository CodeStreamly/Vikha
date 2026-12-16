// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The updater's own HTTP routes, served on the copy's internal network to the app only.
 *
 * @remarks
 * `GET /progress` answers `{"progress": ...}`; `POST /update` with `{"version": "<x.y.z>"}` starts the update and
 * answers 202 `{"progress": ...}`, 422 `{"error": "<why>"}` when refused (another update runs, not a published
 * release, not newer than the running version), 400 for a body that is not one, 502 when the registry or the copy's
 * `.env` could not be read. Every route answers 401 without the secret.
 *
 * Only the app, on the copy's internal network, reaches it: every request must carry
 * `Authorization: Bearer <secret>`, the secret the copy's folder gives both; it is compared in constant time and never
 * logged.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Server } from 'node:http';
import { Hono, type MiddlewareHandler } from 'hono';
import type { ErrorReporter } from '../application/ports.ts';
import type { UpdateRunner } from '../application/updating.ts';
import type { UpdateProgress } from '../domain/updates.ts';
import { answering, failed, json, withBody, type Bound, type Ctx } from './answering.ts';
import { listen } from './server.ts';
import { startAnswer } from './updates.ts';

/** The most an update's body may take. */
const MAX_UPDATE = 1024;

/** The host names the app reaches the updater by: its compose service's name, and this machine. */
const HOSTS: ReadonlySet<string> = new Set(['updater', '127.0.0.1', 'localhost']);

/** What the updater serves with: its use case, its secret, and where an unexpected failure goes. */
interface UpdaterDeps {
  readonly runner: UpdateRunner;
  readonly secret: string;
  readonly reporter: ErrorReporter;
}

/** The text's SHA-256, so two secrets of any length compare in constant time. */
function digest(text: string): Buffer {
  return createHash('sha256').update(text).digest();
}

/** Whether the Authorization header carries the secret. */
export function hasSecret(header: string | undefined, secret: string): boolean {
  const given = /^Bearer (.+)$/u.exec(header ?? '')?.[1] ?? '';
  return secret !== '' && timingSafeEqual(digest(given), digest(secret));
}

/** Every route behind the secret: 401 without it. */
function secretOnly(secret: string): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (hasSecret(c.req.header('Authorization'), secret)) await next();
    else c.res = json(c, 401, { error: 'the updater answers only the app of this copy' });
  };
}

/** The updater's routes. */
function updaterApp(deps: UpdaterDeps): Hono<Bound> {
  const app = new Hono<Bound>();
  const start = (version: string): Promise<UpdateProgress> => deps.runner.request(version);
  const failure = 'The update could not be checked';
  app.use(answering(HOSTS));
  app.use(secretOnly(deps.secret));
  app.get('/progress', (c) => json(c, 200, { progress: deps.runner.progress() }));
  app.post('/update', (c) => withBody(c, MAX_UPDATE, (text) => startAnswer(c, deps, { text, start, failure })));
  app.notFound((c: Ctx) => json(c, 404, { error: 'Not Found' }));
  app.onError((error, c: Ctx) =>
    failed(c, deps, { error, status: 500, message: 'Something went wrong in the updater' }),
  );
  return app;
}

/** The updater listening on the port (0: any free one). */
export function serveUpdater(deps: UpdaterDeps, port: number): Promise<Server> {
  const app = updaterApp(deps);
  return listen((request) => app.fetch(request), deps.reporter, port);
}
