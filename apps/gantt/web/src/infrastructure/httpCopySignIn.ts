// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in at the local server (`GET`, `PUT` and `DELETE /api/copy/sign-in`, and `DELETE` of its `/trial`;
 * `apps/gantt/server/src/interface/signInSetup.ts`) as the page's CopySignInStore.
 *
 * @remarks
 * Every answer is the whole {@link CopySignIn}, refused whole when the page cannot read it. To a read, a 403 (not this
 * person's to set up) and a 404 (the copy's environment sets it) are none; to an act, each refusal is a
 * {@link RequestRefusedError} with the server's reason, of a kind the page has its own words for a
 * {@link SignInRefusedError}: not this person's to set up (403), no secret kept for the client saved (400 with
 * `reason: "no-secret"`).
 */
import { NO_SECRET_KEPT, type CopySignIn } from '@vikha/domain';
import { SignInRefusedError, type CopySignInStore, type SignInRefusal } from '../application/copySignIn.ts';
import { RequestRefusedError } from '../application/ports.ts';
import { copySignInOf } from './copySignInAnswer.ts';
import { bodyOf, failureOf, fieldOf, jsonRequest, readRequest, type Fetch, type Reply } from './serverAnswer.ts';

/** Where the sign-in is read, saved and removed. */
const PATH = '/api/copy/sign-in';

/** The statuses of a sign-in that is not there for this person to set up. */
const NONE_HERE = new Set([403, 404]);

/** The statuses the server refuses an act with, saying why. */
const REFUSED = new Set([400, 401, 403, 404]);

/** The status to a person who may not set the sign-in up. */
const FORBIDDEN = 403;

/** Which refusal this answer is, of those the page has its own words for; null for any other. */
function kindOf(status: number, body: unknown): SignInRefusal | null {
  if (status === FORBIDDEN) return 'notAllowed';
  return fieldOf(body, 'reason') === NO_SECRET_KEPT ? 'noSecret' : null;
}

/** How the sign-in stands, as the reply says. */
async function standingIn(reply: Reply): Promise<CopySignIn> {
  const body = await bodyOf(reply);
  const answer = copySignInOf(body);
  if (!reply.ok || answer === null) throw failureOf(reply.status, body);
  return answer;
}

/** How it stands after an act; a refusal with its reason when the server refused it. */
async function changedIn(reply: Reply): Promise<CopySignIn> {
  if (!REFUSED.has(reply.status)) return standingIn(reply);
  const body = await bodyOf(reply);
  const { message } = failureOf(reply.status, body);
  const kind = kindOf(reply.status, body);
  throw kind === null ? new RequestRefusedError(message) : new SignInRefusedError(kind, message);
}

/** GET reads it, PUT saves a client on trial, DELETE drops the one on trial or removes every one. */
export function httpCopySignIn(fetchFn: Fetch<'GET' | 'PUT' | 'DELETE'>): CopySignInStore {
  return {
    read: async () => {
      const reply = await fetchFn(PATH, readRequest('GET'));
      return NONE_HERE.has(reply.status) ? null : standingIn(reply);
    },
    save: async (client) => changedIn(await fetchFn(PATH, jsonRequest('PUT', client))),
    drop: async () => changedIn(await fetchFn(`${PATH}/trial`, readRequest('DELETE'))),
    remove: async () => changedIn(await fetchFn(PATH, readRequest('DELETE'))),
  };
}
