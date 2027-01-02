// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Team and access» over HTTP: `GET /api/members` lists everyone in the workspace with their role, rights and state, and
 * the roles the workspace keeps, each as far as the person is told of them (`{"members", "roles"}`);
 * `PUT /api/members` with `{"member": {...}, "note": "why"}` sets one person's and answers the list after it.
 *
 * @remarks
 * Only where sign-in is set up: without it nobody signs in, so nobody has access of their own. The rights guard lets
 * a person see the list with the right to see people, roles or the settings, as much of it as they are told
 * (`domain/seatsSeen.ts`), and change it with the right to change roles (`rights.ts`); the use case holds the rules
 * again (`domain/seatChanges.ts`). One with no card on the team is listed by their email, `person` null; an owner off the
 * team who entered by name has neither, and is left out. Answers: 200, 400 a malformed body, 403 not allowed, 422 no workspace.
 */
import type { WorkspaceMember } from '@vikha/domain';
import type { Hono } from 'hono';
import { afterKept } from '../application/afterSave.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { NotAllowedError } from '../domain/members.ts';
import { rolesSeen } from '../domain/rolesTold.ts';
import { membersSeen } from '../domain/seatsSeen.ts';
import { rightsIn } from './rights.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { memberSave } from './memberBodies.ts';
import { bodyAnswered } from './refusals.ts';
import type { Services } from './services.ts';
import { servicesIn } from './requestWorkspace.ts';
import { signedInPerson } from './signIn.ts';
import { signInOf } from './signIns.ts';

/** The largest body taken: 64 KB, a person with every project named. */
const LIMIT = 64 * 1024;

/** Whether a member has something to be shown by: a place on the team, or an address that is somebody's mailbox (#377). */
function isShown({ person, email }: WorkspaceMember): boolean {
  return person !== null || mailboxOf(email) !== null;
}

/** Everyone in the workspace the person is told of, as the page draws them. */
async function listed(c: Ctx, services: Services): Promise<Response> {
  const [roles, rights] = [await services.team.roles(), rightsIn(c)];
  const members = membersSeen(await services.team.members(), { roles, rights }).filter(isShown);
  return json(c, 200, { members, roles: rolesSeen(roles, members, rights) });
}

/** What this answers where the copy has sign-in; not found where it has none. */
export function whereSignedIn(c: Ctx, answer: () => Promise<Response>): Response | Promise<Response> {
  return signInOf(c) === null ? json(c, 404, { error: 'Not Found' }) : answer();
}

/** One person's access set as the body says, by the person signed in, and everyone after it. */
function changed(c: Ctx): Promise<Response> {
  return bodyAnswered(c, { limit: LIMIT, forbidding: NotAllowedError }, async (text) => {
    const [member, note] = memberSave(text);
    await servicesIn(c).team.change(signedInPerson(c).email, member, note);
    return afterKept(() => listed(c, servicesIn(c)));
  });
}

/** `GET /api/members` and `PUT /api/members`, where sign-in is set up. */
export function memberRoutes(app: Hono<Bound>): void {
  app.get('/api/members', (c) => whereSignedIn(c, () => listed(c, servicesIn(c))));
  app.put('/api/members', (c) => whereSignedIn(c, () => changed(c)));
}
