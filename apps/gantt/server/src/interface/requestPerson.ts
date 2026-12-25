// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a request comes from: the person of the sign-in it is served through, who is in a workspace of the copy; and,
 * where the copy asks for the account alone, one that is in none (#388).
 *
 * @security an account in no workspace - it is told so, may sign out, and may make a workspace on a copy on its own
 * machine; every other route is asked for with `requestPerson`, to which it is nobody
 */
import type { SignInService } from '../application/signIn.ts';
import type { Session, SignedIn, Standing } from '../application/signInPorts.ts';
import type { KeptSignIn, SignInWay } from '../application/switcher.ts';
import { personAt } from './addressedPerson.ts';
import type { Ctx } from './answering.ts';
import { loneStanding } from './loneSession.ts';
import type { ServedWorkspaces } from './services.ts';
import { chosenSignIn, keeping, keptSignIns, personBy, type Chosen, type Doors } from './signIns.ts';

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

/** Who the request comes from, through the sign-in it is served through; null when it names nobody now. */
export async function requestPerson(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Found | null> {
  const at = c.get('at');
  if (at !== undefined) {
    const met = await personAt(c, at, { doors, served });
    return met === null ? null : { ...met, asked: at.id, name: nameIn(met.by) };
  }
  const chosen = await chosenNow(c);
  if (chosen === null) return null;
  const { by, asked } = chosen;
  if (by === null) return lonePerson(c, asked);
  const known = await personBy(c, by, doors);
  return known === null ? null : { ...known, by, asked, name: nameIn(by) };
}

/** The account's sign-in the request is served through, and its way; none for the lone session. */
interface Through extends Chosen {
  readonly way: Extract<SignInWay, { kind: 'account' }> | undefined;
}

/** The account's sign-in a request at the copy's own address is served through; null for a name, none, or elsewhere. */
async function accountThrough(c: Ctx): Promise<Through | null> {
  const chosen = c.get('at') === undefined ? await chosenNow(c) : null;
  const way = chosen?.by?.way;
  return chosen === null || way?.kind === 'name' ? null : { ...chosen, way };
}

/** Whose session this sign-in holds, and whether they are in a workspace; the lone session's where there is none. */
function standingBy(c: Ctx, signIn: SignInService, { by, way }: Through): Promise<Standing | null> {
  return by === null || way === undefined ? loneStanding(c) : signIn.standing(way.session, keeping(c, by));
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
  const through = await accountThrough(c);
  if (signIn === null || through === null) return { found: await requestPerson(c, doors, served), outside: null };
  const { by, asked } = through;
  const standing = await standingBy(c, signIn, through);
  if (standing === null) return { found: null, outside: null };
  const { isIn, ...known } = standing;
  const account = { ...known, by, asked, name: null };
  return isIn ? { found: account, outside: null } : { found: null, outside: account };
}
