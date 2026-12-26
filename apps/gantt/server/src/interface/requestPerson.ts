// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a request comes from: the person of the sign-in it is served through, who is in a workspace of the copy; and,
 * where the copy asks for the account or the name alone, one that is in none (#388, #386).
 *
 * @security an account or a name in no workspace - it is told so, may sign out, and may make a workspace where the copy
 * lets it; to every other route it is nobody
 */
import type { Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Addressed } from '../application/workspacePorts.ts';
import { personAt } from './addressedPerson.ts';
import type { Ctx } from './answering.ts';
import { loneStanding } from './loneSession.ts';
import type { ServedWorkspaces } from './services.ts';
import { chosenSignIn, keptSignIns, personBy, standingBy, type Chosen, type Doors } from './signIns.ts';

/** Who a request comes from, through which of the browser's sign-ins, the name they entered by, what it asks for. */
export interface Found {
  readonly person: SignedIn;
  readonly renewed: Session | null;
  readonly by: KeptSignIn | null;
  readonly asked: string | null;
  /** The name typed, for a person entered by name; null for an account. */
  readonly name: string | null;
}

/**
 * Who a request comes from where an account or a name alone is enough: somebody in a workspace, one in none, or nobody.
 */
export interface Met {
  readonly found: Found | null;
  /** The account or the name in no workspace; null when the request comes from somebody in one, or from nobody. */
  readonly outside: Found | null;
}

/** Who the lone session names in a workspace, and what the request asks for; null for an account in none. */
export async function lonePerson(c: Ctx, asked: string | null): Promise<Found | null> {
  const standing = await loneStanding(c);
  if (standing?.isIn !== true) return null;
  const { person, renewed } = standing;
  return { person, renewed, by: null, asked, name: null };
}

/**
 * The sign-in the request is served through, a lone session in its way asked about; past a dead one, another only where
 * the request asks who is there, else none.
 */
async function chosenNow(c: Ctx): Promise<Chosen | null> {
  if (chosenSignIn(c, keptSignIns(c))?.by === null) await loneStanding(c);
  return chosenSignIn(c, keptSignIns(c));
}

/**
 * Whether the request was to be served through the lone session, and that names nobody: it is nobody's then.
 *
 * @security a route that asks every sign-in of the browser itself - asked first, so nothing is opened or used up for
 * another person than the page was opened for
 */
export async function isOfDeadLone(c: Ctx): Promise<boolean> {
  if (chosenSignIn(c, keptSignIns(c))?.by !== null) return false;
  return (await chosenNow(c)) === null;
}

/** The name typed for this sign-in; null for an account's. */
function nameIn({ way }: KeptSignIn): string | null {
  return way.kind === 'name' ? way.name : null;
}

/** Who a request at this workspace's address comes from, somebody in no workspace met on the copy's own machine alone. */
async function metAtAddress(c: Ctx, at: Addressed, from: { doors: Doors; served: ServedWorkspaces }): Promise<Met> {
  const met = await personAt(c, at, from);
  if (met === null) return { found: null, outside: null };
  const { by, person, renewed } = met;
  const one = { by, person, renewed, asked: at.id, name: nameIn(by) };
  return met.where === 'nowhere' ? { found: null, outside: one } : { found: one, outside: null };
}

/** Who the request comes from, through the sign-in it is served through; null when it names nobody now. */
export async function requestPerson(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Found | null> {
  const at = c.get('at');
  if (at !== undefined) {
    const { found } = await metAtAddress(c, at, { doors, served });
    return found;
  }
  const chosen = await chosenNow(c);
  if (chosen === null) return null;
  const { by, asked } = chosen;
  if (by === null) return lonePerson(c, asked);
  const known = await personBy(c, by, doors);
  return known === null ? null : { ...known, by, asked, name: nameIn(by) };
}

/**
 * Who the request comes from, an account or a name in no workspace met as well: at the copy's own address, and on its
 * own machine at a workspace's too (#766).
 *
 * @remarks
 * An account's token is checked once, for who it is and for whether it is in a workspace, so a session renewed by the
 * check is kept for an account in none too.
 */
export async function personOrAccount(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Met> {
  const at = c.get('at');
  if (at !== undefined) return metAtAddress(c, at, { doors, served });
  const chosen = await chosenNow(c);
  if (chosen === null) return { found: null, outside: null };
  const { by } = chosen;
  const standing = await (by === null ? loneStanding(c) : standingBy(c, by, doors));
  if (standing === null) return { found: null, outside: null };
  const { isIn, ...known } = standing;
  const met = { ...known, ...chosen, name: by === null ? null : nameIn(by) };
  return isIn ? { found: met, outside: null } : { found: null, outside: met };
}
