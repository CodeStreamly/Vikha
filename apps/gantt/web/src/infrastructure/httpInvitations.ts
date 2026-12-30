// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's invitations (`/api/invitations`, `apps/gantt/server/src/interface/invitations.ts`) as the page's
 * InvitationServer.
 *
 * @remarks
 * A refusal (400, 401, 403, 404, 410 or 422) carries `{error}`, a sentence for the person, and is an
 * {@link InvitationRefusedError}, with `{reason}` where the link is what is wrong. The token goes in the body, so no
 * address and no log holds it.
 */
import {
  InvitationRefusedError,
  type InvitationServer,
  type Invited,
  type OpenInvitation,
} from '../application/invitation.ts';
import { ROLE_WORDS } from '../application/members.ts';
import { memberOf } from './httpMembers.ts';
import { fieldOf, jsonRequest, oneOf, type Fetch, type Reply } from './serverAnswer.ts';

/** The statuses the server refuses with, saying why. */
const REFUSED = new Set([400, 401, 403, 404, 410, 422]);

/** The first status that is no success. */
const FAILED = 300;

/** The error a failed answer is: the server's refusal in its words with why, else its status. */
function failureOf(status: number, body: unknown): Error {
  const [said, why] = [fieldOf(body, 'error'), fieldOf(body, 'reason')];
  if (!REFUSED.has(status) || typeof said !== 'string') return new Error(`HTTP ${String(status)}`);
  return new InvitationRefusedError(said, typeof why === 'string' ? why : null);
}

/** The invitation an answer says a link opens; null when a field is missing or of another type. */
function invitationOf(body: unknown): OpenInvitation | null {
  const workspace = fieldOf(fieldOf(body, 'workspace'), 'name');
  const [email, by] = [fieldOf(body, 'email'), fieldOf(body, 'by')];
  const role = oneOf(ROLE_WORDS, fieldOf(body, 'role'));
  if (typeof workspace !== 'string' || typeof email !== 'string' || typeof by !== 'string') return null;
  return role === null ? null : { workspace, email, role, by };
}

/** The length of a day in a moment the server writes: `2026-12-10`. */
const DAY = 10;

/** The member invited, their link and its last day, as an answer gives them; null when it lacks one. */
function invitedOf(body: unknown): Invited | null {
  const [member, link, expires] = [memberOf(fieldOf(body, 'member')), fieldOf(body, 'link'), fieldOf(body, 'expires')];
  if (member === null || typeof link !== 'string' || typeof expires !== 'string') return null;
  return { member, link, until: expires.slice(0, DAY) };
}

/** What a reply that is a success says; any other is thrown as the failure it is. */
async function saidBy(reply: Reply): Promise<unknown> {
  const body: unknown = await reply.json();
  if (reply.status >= FAILED) throw failureOf(reply.status, body);
  return body;
}

/** What a reply answers, as `take` takes it. */
async function taken<T>(reply: Reply, take: (body: unknown) => T | null): Promise<T> {
  const body = await saidBy(reply);
  const answer = take(body);
  if (answer === null) throw failureOf(reply.status, body);
  return answer;
}

/** Invite, read a link and join, each a POST. */
export function httpInvitations(fetchFn: Fetch<'POST'>): InvitationServer {
  const post = (path: string, body: object): Promise<Reply> => fetchFn(path, jsonRequest('POST', body));
  return {
    invite: async (person) => taken(await post('/api/invitations', person), invitedOf),
    read: async (token) => taken(await post('/api/invitations/read', token === null ? {} : { token }), invitationOf),
    accept: async () => {
      await saidBy(await post('/api/invitations/accept', {}));
    },
  };
}
