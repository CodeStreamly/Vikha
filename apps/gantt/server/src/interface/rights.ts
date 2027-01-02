// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rights every closed route needs: the person the session names is found in the workspace, and a route
 * whose right they lack answers 403.
 *
 * @remarks
 * Runs after the session guard. A person not in the workspace (a stranger, invited and not in yet, or one who left)
 * gets 403 on every closed route; so does a person entered by name on a copy without sign-in, each name a person of
 * its own (#379). A request of such a copy that names nobody is its owner's, as before people signed in. The routes read the rights made here (`rightsIn`); the plan goes out narrowed
 * to them (`domain/seen.ts`). Anyone in the workspace but a client
 * may allow an AI client: its grant carries them, and its agent
 * reads with their rights (`agentReach.ts`); the routes of the connected clients narrow them to the person's own
 * (`clientsHere.ts`).
 *
 * The rights are made when a request comes, and anew once it has waited: for the rest of its body (`withBody`), for a
 * pull or for the tracker's answer (`askerAgain`).
 *
 * A route that changes what the whole copy shares (`copys`) needs its right in the workspace the person is in on the
 * copy's own machine; on a server it needs the copy's owner (`domain/copyOwner.ts`), judged in the copy's first
 * workspace: everybody else is told whose it is.
 */
import {
  holdingStill,
  NoLongerInError,
  type GroundAtHand,
  type ReadingAsker,
  type Saver,
  type SavingAsker,
} from '../application/author.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import { mayNameAny, NamingRefusedError } from '../domain/naming.ts';
import { isMet, LackingRightError, OF_SETTINGS, type Need } from '../domain/needs.ts';
import type { Rights } from '../domain/rights.ts';
import type { Hono, MiddlewareHandler } from 'hono';
import { json, keptBy, type Bound, type Ctx, type Refused } from './answering.ts';
import { isOwnerOfCopy, ownsAllData } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { closedFor } from './routeNeeds.ts';
import { askingPerson } from './signIn.ts';
import type { Services } from './services.ts';
import { signInOf } from './signIns.ts';
import { servicesIn } from './requestWorkspace.ts';

/** The answer to a person who is not in the workspace. */
const NOT_IN = 'You are not in this workspace';

/** What a route that reads who asks before anybody judged them is told it is not behind. */
const GUARD = 'the rights guard';

/** Why the person's rights here do not let them through; null when they do. */
function refusedHere(rights: Rights | null, need: Need | undefined): string | null {
  if (rights === null) return NOT_IN;
  return need === undefined || isMet(rights, need) ? null : new LackingRightError(need).message;
}

/**
 * What a route of the whole copy is judged by: why the person's rights refuse it (null: they do not), what it does, and
 * whether it takes the data of every workspace.
 */
interface Judged {
  readonly here: string | null;
  readonly does: string;
  readonly isAll: boolean;
}

/**
 * Whether what the whole copy shares, or all of its data, is the asker's to touch, their rights here letting them.
 *
 * @security a change to what the whole copy shares - what the person's rights say is the answer on the copy's own
 * machine, unless all of the data is asked for; on a server the copy's owner alone passes, and a request that names
 * nobody never does
 */
function ownsCopyWide(c: Ctx, first: Services, isAll: boolean): Promise<boolean> {
  const email = c.get('signedIn')?.email ?? null;
  return isAll ? ownsAllData(c, first, email) : isOwnerOfCopy(c, first, { email, isAllowedHere: true });
}

/** Why a route of the whole copy is refused; null when it is not. */
async function refusedCopyWide(c: Ctx, first: Services, { here, does, isAll }: Judged): Promise<string | null> {
  if (here === null && (await ownsCopyWide(c, first, isAll))) return null;
  return (isLocalCopy(c) ? here : null) ?? copyOwnersOnly(does);
}

/** The rights of what names nobody: the owner's on a copy without sign-in, none on one with it. */
export async function rightsOfNobody({ signIn, team }: Services): Promise<Rights | null> {
  return signIn === null ? team.ownersRights() : null;
}

/** The rights of whoever the request comes from: the person's, or the owner's where it names nobody. */
async function rightsAsked(c: Ctx, services: Services, ground?: GroundAtHand): Promise<Rights | null> {
  const person = c.get('signedIn');
  if (person !== undefined) return services.team.rightsNow(person.email, ground);
  return rightsOfNobody(services);
}

/** Why the request is refused by the rights its sender has now; null when it is not, those rights kept for the routes. */
async function refusedNow(c: Ctx, first: Services): Promise<string | null> {
  const [closed, isNamed] = [closedFor(c), c.get('signedIn') !== undefined];
  const rights = await rightsAsked(c, servicesIn(c));
  const here = isNamed ? refusedHere(rights, closed?.need) : null;
  const refused = await (closed?.copys === undefined
    ? here
    : refusedCopyWide(c, first, { here, does: closed.copys, isAll: closed.isAll === true }));
  if (rights !== null) c.set('rights', rights);
  return refused;
}

/**
 * The same asked again once a wait is over, in the workspace with this id, which the request was judged in; one whose
 * workspace gave way to another meanwhile, or whose sign-in was set up or taken away, is not in it.
 */
async function refusedAfterWait(c: Ctx, first: Services, judgedIn: string | undefined): Promise<string | null> {
  const { workspace, signIn } = servicesIn(c);
  await workspace.heldAsKept();
  if ((signInOf(c) === null) !== (signIn === null)) return NOT_IN;
  const refused = await refusedNow(c, first);
  return workspace.held()?.id === judgedIn ? refused : NOT_IN;
}

/** What a refusal of the request answers: why, and the kind the page knows it by where its route has one. */
function told(c: Ctx, error: string): Refused {
  const kind = closedFor(c)?.kind;
  return { error, ...(kind === undefined ? {} : { kind }) };
}

/** The person's rights made and kept for the routes, a route they may not reach refused, and the way to judge again. */
function rightsGuard(first: Services): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const judgedIn = servicesIn(c).workspace.held()?.id;
    const refused = await refusedNow(c, first);
    if (refused !== null) return json(c, 403, told(c, refused));
    c.set('judgeAgain', async () => {
      const again = await refusedAfterWait(c, first, judgedIn);
      return again === null ? null : told(c, again);
    });
    return next();
  };
}

/**
 * The rights of whoever the request comes from, as the guard made them: the person's, or the owner's where a request of
 * a copy without sign-in names nobody.
 *
 * @throws Error when the guard did not run before the route: a closed route needs it.
 */
export function rightsIn(c: Ctx): Rights {
  return keptBy(c, 'rights', GUARD);
}

/**
 * The rights of whoever the request comes from, who may change what some project is called.
 *
 * @throws NamingRefusedError with this reason when they may not.
 */
export function namingRightsIn(c: Ctx, reason?: string): Rights {
  const rights = rightsIn(c);
  if (!mayNameAny(rights)) throw new NamingRefusedError(reason);
  return rights;
}

/** Why one whose role makes no project makes none. */
export const MAKERS_ONLY = 'Only someone who may make projects in this workspace makes one';

/**
 * Whom the request comes from, who makes projects in Vikha itself.
 *
 * @security making a project - the right to create a plan, whatever else a person may change
 *
 * @throws NamingRefusedError when they do not.
 */
export function makerIn(c: Ctx, services: Services): RequestAsker {
  if (!rightsIn(c).may('plan', 'create')) throw new NamingRefusedError(MAKERS_ONLY);
  return askerIn(c, services);
}

/**
 * Whether whoever the request comes from may set what the whole copy shares or, `isAll`, save all of its data, judged
 * as the routes that do it are.
 */
export async function mayTouchCopy(c: Ctx, first: Services, { isAll }: Pick<Judged, 'isAll'>): Promise<boolean> {
  return refusedHere(rightsIn(c), OF_SETTINGS.changed) === null && (await ownsCopyWide(c, first, isAll));
}

/**
 * Who saves what the request brings: the rights the guard made, and how it is made sure, right before the save is
 * written, that they are held still.
 */
export function saverIn(c: Ctx): Saver {
  const rights = rightsIn(c);
  return { rights, heldStill: holdingStill(rights, NOT_IN, (ground) => rightsNow(c, servicesIn(c), ground)) };
}

/** Whom a request asks for, to read and to save. */
interface RequestAsker extends ReadingAsker, SavingAsker {}

/** Whom the request asks for: their rights, and the email they are known by (null: the copy's owner). */
export function askerIn(c: Ctx, services: Services): RequestAsker {
  const email = askingPerson(c, services)?.email ?? null;
  return { ...saverIn(c), email, again: () => askerAgain(c, services) };
}

/** Why the request is refused once a wait is over, judged as the guard judged it; null when it is not. */
export async function refusedByNow(c: Ctx): Promise<string | null> {
  return (await keptBy(c, 'judgeAgain', GUARD)())?.error ?? null;
}

/**
 * Whom the request asks for once a wait is over, the request judged again as the guard judged it.
 *
 * @security a pull, a tracker's answer, a long file - what comes after the wait goes by the rights held then
 *
 * @throws NoLongerInError with the guard's refusal when the request is refused by now.
 */
export async function askerAgain(c: Ctx, services: Services): Promise<RequestAsker> {
  const refused = await refusedByNow(c);
  if (refused !== null) throw new NoLongerInError(refused);
  return askerIn(c, services);
}

/** The same for {@link makerIn}: who makes projects still; throws as both do. */
export async function makerAgain(c: Ctx, services: Services): Promise<RequestAsker> {
  await askerAgain(c, services);
  return makerIn(c, services);
}

/**
 * The rights the person has at this moment, for an answer that goes on after the guard; null once they are not in the
 * workspace, or sign-in was set up or taken away since the request came.
 *
 * @security an open stream - a person who left, or came in by a door since closed, is sent nothing more; what the rest
 * are told is narrowed to these rights
 */
export async function rightsNow(c: Ctx, services: Services, ground?: GroundAtHand): Promise<Rights | null> {
  if ((signInOf(c) === null) !== (services.signIn === null)) return null;
  return rightsAsked(c, services, ground);
}

/**
 * The rights guard on every request, `first` the services of the copy's first workspace.
 *
 * @remarks
 * It lets through a request that names nobody (one nobody signed in for, and on a copy without sign-in one nobody
 * entered by name), but on a server never to what the whole copy shares.
 */
export function rightsRoutes(app: Hono<Bound>, first: Services): void {
  app.use(rightsGuard(first));
}
