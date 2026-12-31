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
 * A route that changes what the whole copy shares (`copys`) needs its right in the workspace the person is in on the
 * copy's own machine; on a server it needs the copy's owner (`domain/copyOwner.ts`), judged in the copy's first
 * workspace: everybody else is told whose it is.
 */
import type { Asker } from '../application/author.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import { mayNameAny, NamingRefusedError } from '../domain/naming.ts';
import {
  OF_COSTS,
  isMet,
  LackingRightError,
  MONEY_SEEN,
  OF_PAYMENTS,
  OF_PEOPLE,
  OF_SETTINGS,
  OF_TASKS,
  ROLES_SAVED,
  type Need,
} from '../domain/needs.ts';
import type { Rights } from '../domain/rights.ts';
import type { Hono, MiddlewareHandler } from 'hono';
import { json, keptBy, type Bound, type Ctx } from './answering.ts';
import { isOwnerOfCopy, ownsAllData } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { askingPerson } from './signIn.ts';
import type { Services } from './services.ts';
import { signInOf } from './signIns.ts';
import { servicesIn } from './requestWorkspace.ts';

/** A route that takes a right: its method, its path, the right. */
interface Closed {
  readonly method: string;
  readonly path: RegExp;
  readonly need: Need;
  /** What it does to the whole copy, as its refusal names it; absent for a route of one workspace. */
  readonly copys?: string;
  /** That it takes the data of every workspace, so the copy's owner is asked for on its own machine too. */
  readonly isAll?: true;
}

/** What each route needs; a closed route not named here needs only to be in the workspace, its answer narrowed to them. */
const NEEDS: readonly Closed[] = [
  { method: 'POST', path: /^\/api\/problems\/marks$/, need: OF_TASKS.changed },
  { method: 'POST', path: /^\/api\/people\/[^/]+\/card$/, need: OF_PEOPLE.carded },
  { method: 'PUT', path: /^\/api\/notes$/, need: OF_PEOPLE.seen },
  { method: 'PUT', path: /^\/api\/settings$/, need: OF_SETTINGS.changed },
  { method: 'GET', path: /^\/api\/workspace$/, need: OF_SETTINGS.seen },
  { method: 'PUT', path: /^\/api\/workspace$/, need: OF_SETTINGS.changed },
  { method: 'POST', path: /^\/api\/workspace\/(tracker|work)$/, need: OF_SETTINGS.changed },
  { method: '*', path: /^\/api\/workspace\/calendar$/, need: OF_SETTINGS.changed },
  { method: 'GET', path: /^\/api\/rates$/, need: MONEY_SEEN },
  { method: 'POST', path: /^\/api\/payments$/, need: OF_PAYMENTS.added },
  { method: 'POST', path: /^\/api\/payments\//, need: OF_PAYMENTS.saved },
  { method: 'POST', path: /^\/api\/costs$/, need: OF_COSTS.saved },
  { method: 'POST', path: /^\/api\/tasks$/, need: OF_TASKS.added },
  { method: 'POST', path: /^\/api\/tasks\//, need: OF_TASKS.changed },
  { method: 'POST', path: /^\/api\/updates$/, need: OF_SETTINGS.changed, copys: 'starts an update' },
  { method: 'POST', path: /^\/api\/updates\/check$/, need: OF_SETTINGS.changed, copys: 'asks for new releases' },
  { method: 'PUT', path: /^\/api\/updates\/channel$/, need: OF_SETTINGS.changed, copys: 'changes the update channel' },
  {
    ...{ method: 'PUT', path: /^\/api\/updates\/night$/, need: OF_SETTINGS.changed },
    copys: 'turns the night updates on or off',
  },
  ...['POST', 'PUT'].map((method) => ({
    ...{ method, path: /^\/api\/backup$/, need: OF_SETTINGS.changed },
    ...({ copys: 'saves all of its data', isAll: true } as const),
  })),
  { method: 'GET', path: /^\/api\/members$/, need: OF_PEOPLE.listed },
  { method: 'PUT', path: /^\/api\/members$/, need: OF_PEOPLE.roles },
  { method: 'POST', path: /^\/api\/invitations$/, need: OF_PEOPLE.added },
  { method: 'POST', path: /^\/api\/workspace\/roles$/, need: ROLES_SAVED },
];

/** The answer to a person who is not in the workspace. */
const NOT_IN = 'You are not in this workspace';

/** What a route that reads who asks before anybody judged them is told it is not behind. */
const GUARD = 'the rights guard';

/** The closed route the request is for, by its method and its path as the router matches it; none for one not named. */
function closedFor(c: Ctx): Closed | undefined {
  return NEEDS.find((one) => (one.method === '*' || one.method === c.req.method) && one.path.test(c.req.path));
}

/** The person's rights in the workspace the request is served from; null for one who is not in it now. */
async function rightsHere({ team }: Services, email: string): Promise<Rights | null> {
  const member = await team.memberOf(email);
  return member?.state === 'active' ? team.rightsOf(member, email) : null;
}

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

/** The rights of whoever the request comes from: the person's, or the owner's where it names nobody. */
async function rightsAsked(c: Ctx, services: Services): Promise<Rights | null> {
  const person = c.get('signedIn');
  if (person !== undefined) return rightsHere(services, person.email);
  return services.signIn === null ? services.team.ownersRights() : null;
}

/** The person's rights made once and kept for the routes, and a route they may not reach refused. */
function rightsGuard(first: Services): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const [closed, isNamed] = [closedFor(c), c.get('signedIn') !== undefined];
    const rights = await rightsAsked(c, servicesIn(c));
    const here = isNamed ? refusedHere(rights, closed?.need) : null;
    const refused = await (closed?.copys === undefined
      ? here
      : refusedCopyWide(c, first, { here, does: closed.copys, isAll: closed.isAll === true }));
    if (refused !== null) return json(c, 403, { error: refused });
    if (rights !== null) c.set('rights', rights);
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
export function makerIn(c: Ctx, services: Services): Asker {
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

/** Whom the request asks for: their rights, and the email they are known by (null: the copy's owner). */
export function askerIn(c: Ctx, services: Services): Asker {
  return { rights: rightsIn(c), email: askingPerson(c, services)?.email ?? null };
}

/**
 * The rights the person has at this moment, for an answer that goes on after the guard; null once they are not in the
 * workspace, or sign-in was set up or taken away since the request came.
 *
 * @security an open stream - a person who left, or came in by a door since closed, is sent nothing more; what the rest
 * are told is narrowed to these rights
 */
export async function rightsNow(c: Ctx, services: Services): Promise<Rights | null> {
  if ((signInOf(c) === null) !== (services.signIn === null)) return null;
  return rightsAsked(c, services);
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
