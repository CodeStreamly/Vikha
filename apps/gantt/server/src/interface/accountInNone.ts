// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the session answers somebody in no workspace of the copy, an account (#388) or a name new to it (#386): who it
 * is, the ways in, whether it may make a workspace here, and on a server that the copy is not its own; the routes that
 * are its too; and whether the session says the copy is empty.
 *
 * @remarks
 * It may make one on the copy's own machine, and on a server only while the copy holds no workspace at all: that one is
 * the copy's first, and whoever makes it owns the copy; or when it is whom the environment names as the copy's owner;
 * or where the copy's sign-up is open (#394), and is then told the copy is not its own. At a workspace's address, where the copy's own machine answers
 * it too (#766), it is also told the copy's own (`home`).
 *
 * @security an account or a name in no workspace - it is told of itself and the copy's ways in, never of a workspace
 */
import { isNamedOwner } from '../application/copyOwner.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { json, type Ctx } from './answering.ts';
import { toldOfOwner } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { homeField } from './places.ts';
import type { Found } from './requestPerson.ts';
import type { ServedWorkspaces } from './services.ts';

/** The route that ends a sign-in, one in no workspace too: the session is its own (#388). */
const SIGN_OUT = 'POST /api/sign-out';

/** The routes that make a workspace, which somebody in none may ask for where they may make one (#388, #386). */
const MAKING_ROUTES = ['POST /api/workspaces', 'GET /api/workspaces/address'];

/** Who asks, and what it is offered to come in by (the ways, the names entered). */
interface Asking {
  readonly outside: Found;
  readonly offers: object;
}

/**
 * Whether whoever makes a workspace now owns the copy by it: it holds none at all, neither its first nor one beside it,
 * and its environment names nobody as its owner.
 *
 * @remarks
 * AI clients register in the copy's first workspace, else in its oldest, so that one is empty only when there is none.
 */
export async function isUnowned(served: ServedWorkspaces): Promise<boolean> {
  return served.first().namedOwner === null && (await served.registry()).workspace.isEmpty();
}

/**
 * Whether the session says the copy is empty, where the page tells who will own it: whoever makes its first workspace.
 *
 * @remarks
 * On a server it is while nobody owns the copy (`isUnowned`); on its own machine, while its first holds none.
 */
export async function isSaidEmpty(c: Ctx, served: ServedWorkspaces): Promise<boolean> {
  return isLocalCopy(c) ? served.first().workspace.isEmpty() : isUnowned(served);
}

/**
 * Whether a workspace this address makes here has no other owner of the copy over it: on its own machine, by whom the
 * environment names as the copy's owner, or the first of a copy.
 */
async function isTheirs(c: Ctx, served: ServedWorkspaces, email: string): Promise<boolean> {
  return isLocalCopy(c) || isNamedOwner(served.first(), email) === true || isUnowned(served);
}

/** Whether this address, in no workspace, may make one: where it would be theirs alone, or the sign-up is open. */
async function mayMakeInNone(c: Ctx, served: ServedWorkspaces, email: string): Promise<boolean> {
  return served.first().isSignUpOpen || isTheirs(c, served, email);
}

/** Whether the route is also for whoever this is, in no workspace: they sign out, and make a workspace where they may. */
export async function isOfNone(c: Ctx, served: ServedWorkspaces, { person }: Found): Promise<boolean> {
  const route = `${c.req.method} ${c.req.path}`;
  return route === SIGN_OUT || (MAKING_ROUTES.includes(route) && (await mayMakeInNone(c, served, person.email)));
}

/**
 * The session's answer to an account or a name in no workspace: 403 saying so, never of a workspace there is, and
 * whether it may make one: where that would be theirs alone, else as whose the copy is told says (`toldOfOwner`).
 */
export async function answeredInNone(c: Ctx, served: ServedWorkspaces, { outside, offers }: Asking): Promise<Response> {
  const { name, email } = outside.person;
  const isOwn = await isTheirs(c, served, email);
  const error = `This ${outside.name === null ? 'account' : 'name'} is in no workspace`;
  const account = { name, email: mailboxOf(email) };
  const told = { error, reason: 'no-workspace', account, ...offers, add: isOwn, ...homeField(c) };
  const owning = isOwn ? {} : await toldOfOwner(c, served.first(), email);
  return json(c, 403, { ...told, ...owning });
}
