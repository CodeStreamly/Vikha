// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every sign-in a browser keeps, checked at the request: what the workspace switcher lists and opens by, and what an AI
 * client is let into workspaces by.
 *
 * @security every request over several workspaces - who each sign-in names is asked anew, never what a cookie says
 */
import { knownWorkspaces, type KnownWorkspace } from '../application/knownWorkspaces.ts';
import type { HeldSignIn, KeptSignIn, SignInWay } from '../application/switcher.ts';
import { renewedBefore } from './addressedPerson.ts';
import type { Ctx } from './answering.ts';
import { lonePerson } from './requestPerson.ts';
import type { ServedWorkspaces } from './services.ts';
import { nameOf } from './signInCookies.ts';
import { askedOfEach, doorsOf, personBy, renewedWay, type Doors } from './signIns.ts';

/** A browser's sign-in checked now: as kept (null: the lone session), and as the switcher meets it. */
interface Checked {
  readonly kept: KeptSignIn | null;
  readonly held: HeldSignIn;
}

/** Whose the switcher shows a sign-in to be: the account's email, or the name entered, which has no address (#377). */
function whoseOf(way: SignInWay): Pick<HeldSignIn, 'email' | 'name'> {
  return way.kind === 'name' ? { email: null, name: way.name } : { email: way.email, name: null };
}

/** A kept sign-in checked now: who it names, and it as kept with its session renewed. */
async function checked(c: Ctx, doors: Doors, signIn: KeptSignIn): Promise<Checked> {
  const known = await personBy(c, signIn, doors);
  const renewed = known?.renewed ?? null;
  const held = { person: known?.person ?? null, ...whoseOf(signIn.way), entered: signIn.entered };
  return { kept: { ...signIn, way: renewedWay(signIn.way, renewed) }, held };
}

/**
 * Every sign-in the browser keeps, checked now, the lone session last.
 *
 * @remarks
 * A session the request's guard renewed on the way in is asked about as it is now: the refresh token the browser sent
 * works once, and is spent.
 */
export async function holding(c: Ctx, doors: Doors): Promise<readonly Checked[]> {
  const ways = new Map(renewedBefore(c).map((signIn) => [nameOf(signIn), signIn.way]));
  const each = await askedOfEach(c, (signIn) =>
    checked(c, doors, { ...signIn, way: ways.get(nameOf(signIn)) ?? signIn.way }),
  );
  const lone = await lonePerson(c, null);
  if (lone === null) return each;
  const { person } = lone;
  return [...each, { kept: null, held: { person, email: person.email, name: null, entered: [] } }];
}

/** The workspaces the request's browser knows, each with who acts there. */
export async function knownIn(c: Ctx, served: ServedWorkspaces): Promise<readonly KnownWorkspace[]> {
  const held = await holding(c, doorsOf(c, served.first()));
  return knownWorkspaces(
    served.switcher,
    held.map((one) => one.held),
  );
}
