// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * All of the copy's data as a file its owner keeps (#260): `POST /api/backup` makes it, `PUT /api/backup` says that the
 * owner has it, `GET /api/backup` says when the data was last saved so.
 *
 * @remarks
 * `POST` answers 200 with the file, and in the header `X-Vikha-Backup` a JSON of its moment, its length and what it
 * holds, so the page can tell a file cut short; 403 to anybody but the copy's owner (`rights.ts`), 422 while another is
 * being made, 502 with the reason when it could not be. Its making ends once whoever asked for it leaves. `PUT` with
 * `{"at": "<the moment told with the file>"}` keeps that moment as the last one, unless a later one is kept, and answers
 * as `GET` does; 403 as `POST`, 400 for a body that is not one, 422 for a moment later than now. `GET` answers
 * `{"backup": {"at": <ISO 8601, or null>}}`, and `{"backup": null}` to one who may not save it.
 *
 * @security the data of every workspace of the copy - only its owner is given it, one who still is once the file is made,
 *   and nobody else is told of it
 */
import type { Hono } from 'hono';
import { NoLongerInError } from '../application/author.ts';
import type { Backup } from '../application/backup.ts';
import { RefusedError } from '../domain/recording.ts';
import { failed, json, withBody, type Bound, type Ctx } from './answering.ts';
import { attached } from './attached.ts';
import { firstLine, invalid, isMalformed, MAX_BODY, savedMoment } from './bodies.ts';
import { mayTouchCopy, refusedByNow } from './rights.ts';
import type { Services } from './services.ts';

/** The status of an answer that nobody is there to read: whoever asked left before it, which only the log shows. */
const LEFT = 499;

/** Whether a file was not made, or not given, because whoever asked for it left. */
export const isCalledOff = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

/**
 * All of the data made into a file, and answered as `give` does, which asks once more whose it is; what it refuses is let
 * go.
 *
 * @throws what the making and `give` throw.
 */
export async function allDataTo(
  c: Ctx,
  services: Services,
  give: (made: Backup) => Promise<Response>,
): Promise<Response> {
  const made = await services.backup.take(c.req.raw.signal);
  try {
    return await give(made);
  } catch (error: unknown) {
    await made.content.cancel();
    throw error;
  }
}

/** Why the file was not made, `after` the reason what to do then; one whose asker left is no failure of the server's. */
export function whyNotMade(
  c: Ctx,
  services: Services,
  { error, ...then }: { readonly error: unknown; readonly after?: string },
): Response {
  if (isCalledOff(error)) return new Response(null, { status: LEFT });
  if (error instanceof RefusedError) return json(c, 422, { error: `${error.message}${then.after ?? ''}` });
  const message = `The data could not be saved to a file: ${firstLine(error)}`;
  return failed(c, services, { error, status: 502, message, ...then });
}

/** The file made and given, or why it is not. */
async function saved(c: Ctx, services: Services): Promise<Response> {
  try {
    return await allDataTo(c, services, async (made) => {
      const refused = await refusedByNow(c);
      if (refused !== null) throw new NoLongerInError(refused);
      return attached(c, { ...made, type: 'application/octet-stream' });
    });
  } catch (error: unknown) {
    if (error instanceof NoLongerInError) return json(c, 403, { error: error.message });
    return whyNotMade(c, services, { error });
  }
}

/** The moment of the file its owner has kept as the last one, or why it is not. */
async function kept(c: Ctx, services: Services, text: string): Promise<Response> {
  try {
    return json(c, 200, { backup: { at: await services.backup.kept(savedMoment(text)) } });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid('moment of a saved file', error) });
    if (error instanceof RefusedError) return json(c, 422, { error: error.message });
    throw error;
  }
}

/** When the data was last saved so, told to the one who may save it alone. */
async function told(c: Ctx, services: Services): Promise<Response> {
  const isTheirs = await mayTouchCopy(c, services, { isAll: true });
  return json(c, 200, { backup: isTheirs ? { at: await services.backup.last() } : null });
}

/** The routes of the copy's data as a file, `services` being its first workspace's. */
export function backupRoutes(app: Hono<Bound>, services: Services): void {
  app.get('/api/backup', (c) => told(c, services));
  app.post('/api/backup', (c) => saved(c, services));
  app.put('/api/backup', (c) => withBody(c, MAX_BODY, (text) => kept(c, services, text)));
}
