// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the session answers an account in no workspace of the copy (#388): who it is, the ways in, whether it may make a
 * workspace here, and on a server that the copy is not its own; and whether the session says the copy is empty.
 *
 * @remarks
 * On a server a copy with no workspace at all answers it as it answers nobody: signing in again makes the copy's first
 * workspace, that account its owner. On its own machine such a copy lets it make one.
 *
 * @security an account in no workspace - it is told of itself and the copy's ways in, never of a workspace
 */
import { json, type Ctx } from './answering.ts';
import { toldOfOwner } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import type { Found } from './requestPerson.ts';
import type { ServedWorkspaces } from './services.ts';

/** The account that asks, what it is offered to come in by (the ways, the names entered), and what nobody is told. */
interface Asking {
  readonly outside: Found;
  readonly offers: object;
  readonly nobody: object;
}

/**
 * Whether the copy holds no workspace at all, neither its first nor one beside it.
 *
 * @remarks
 * AI clients register in the copy's first workspace, else in its oldest, so that one is empty only when there is none.
 */
async function holdsNone(served: ServedWorkspaces): Promise<boolean> {
  return (await served.registry()).workspace.isEmpty();
}

/**
 * Whether the session says the copy is empty, where the page tells that whoever signs in first owns it.
 *
 * @remarks
 * On a server it is while the copy holds no workspace at all; on its own machine, while its first holds none.
 */
export async function isSaidEmpty(c: Ctx, served: ServedWorkspaces): Promise<boolean> {
  return isLocalCopy(c) ? served.first().workspace.isEmpty() : holdsNone(served);
}

/** The session's answer to an account in no workspace: 403 saying so; 401 where signing in makes the first one. */
export async function answeredInNone(c: Ctx, served: ServedWorkspaces, asking: Asking): Promise<Response> {
  const { outside, offers, nobody } = asking;
  const canAdd = isLocalCopy(c);
  if (!canAdd && (await holdsNone(served))) return json(c, 401, nobody);
  const { name, email } = outside.person;
  const told = { error: 'This account is in no workspace', reason: 'no-workspace', account: { name, email } };
  return json(c, 403, { ...told, ...offers, add: canAdd, ...(await toldOfOwner(c, served.first(), email)) });
}
