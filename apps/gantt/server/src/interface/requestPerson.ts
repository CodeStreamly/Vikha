// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a request comes from: the person of the sign-in it is served through, who is in a workspace of the copy; and,
 * where the copy asks for the account alone, one that is in none (#388).
 *
 * @security an account in no workspace - it is told so, may sign out, and may make a workspace on a copy on its own
 * machine; every other route is asked for with `requestPerson`, to which it is nobody
 */
import type { Carried } from '../application/signIn.ts';
import type { Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import { personAt } from './addressedPerson.ts';
import type { Ctx } from './answering.ts';
import type { ServedWorkspaces } from './services.ts';
import { carried, chosenSignIn, keptSignIns, personBy, type Doors } from './signIns.ts';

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
 * Who a request comes from where an account alone is enough: somebody in a workspace, an account in none, or nobody.
 */
interface Met {
  readonly found: Found | null;
  /** The account in no workspace; null when the request comes from somebody in one, or from nobody. */
  readonly outside: Found | null;
}

/** Who the session kept the way a browser kept it before it kept several names, and what the request asks for. */
export async function legacyPerson(c: Ctx, doors: Doors, asked: string | null): Promise<Found | null> {
  const known = doors.signIn === null ? null : await doors.signIn.who(carried(c));
  return known === null ? null : { ...known, by: null, asked, name: null };
}

/** The name typed for this sign-in; null for an account's. */
function nameIn({ way }: KeptSignIn): string | null {
  return way.kind === 'name' ? way.name : null;
}

/** Who the request comes from, through the sign-in it is served through; null when it names nobody now. */
export async function requestPerson(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Found | null> {
  const at = c.get('at');
  if (at !== undefined) {
    const met = await personAt(c, at, { doors, served });
    return met === null ? null : { ...met, asked: at.id, name: nameIn(met.by) };
  }
  const chosen = chosenSignIn(c, keptSignIns(c));
  if (chosen === null) return null;
  const { by, asked } = chosen;
  if (by === null) return legacyPerson(c, doors, asked);
  const known = await personBy(c, by.way, doors);
  return known === null ? null : { ...known, by, asked, name: nameIn(by) };
}

/** The session of an account's sign-in, or the one kept before the browser kept several (null); null for a name. */
function sessionOf(c: Ctx, by: KeptSignIn | null): Carried | null {
  if (by === null) return carried(c);
  return by.way.kind === 'account' ? by.way.session : null;
}

/** The sign-in the request is served through, and the session of its account. */
interface Through {
  readonly by: KeptSignIn | null;
  readonly asked: string | null;
  readonly session: Carried;
}

/** The account's sign-in a request at the copy's own address is served through; null for a name, none, or elsewhere. */
function accountThrough(c: Ctx): Through | null {
  const chosen = c.get('at') === undefined ? chosenSignIn(c, keptSignIns(c)) : null;
  const session = chosen === null ? null : sessionOf(c, chosen.by);
  return chosen === null || session === null ? null : { by: chosen.by, asked: chosen.asked, session };
}

/**
 * Who the request comes from, an account in no workspace met as well: at the copy's own address only.
 *
 * @remarks
 * The account's token is checked once, for who it is and for whether it is in a workspace, so a session renewed by the
 * check is kept for an account in none too.
 */
export async function personOrAccount(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Met> {
  const { signIn } = doors;
  const through = accountThrough(c);
  if (signIn === null || through === null) return { found: await requestPerson(c, doors, served), outside: null };
  const { session, ...chosen } = through;
  const standing = await signIn.standing(session);
  if (standing === null) return { found: null, outside: null };
  const { isIn, ...known } = standing;
  const account = { ...known, ...chosen, name: null };
  return isIn ? { found: account, outside: null } : { found: null, outside: account };
}
