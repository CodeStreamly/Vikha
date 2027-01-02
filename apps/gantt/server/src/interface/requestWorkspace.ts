// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace each request is served from: the one it asks for (its `vikha_workspace` cookie, else the first its
 * sign-in entered, `signIns.ts`), when the person the session guard found is an active member of it, as the rights
 * guard lets in; else that person's own first workspace; else the copy's first.
 *
 * @remarks
 * Runs after the session guard and before the rights guard, which then finds the person in that workspace. A request
 * nobody signed in for (the page's files, the session's own route), on a server a request to what acts on the whole
 * copy (its updates), and every request of a copy without sign-in that names nobody are served from the copy's first
 * workspace. An agent's call is served from a workspace its credential is of (`mcp.ts`), whatever is found here. A
 * person who does not belong to the workspace asked for is served their own, never that one.
 *
 * At a workspace's own address (`places.ts`) nothing else is served: a person who is not in it is refused there.
 *
 * @security the request's workspace - a cookie never opens a workspace its person does not belong to
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { membershipOf } from '../application/membership.ts';
import { WorkspaceSwitcher } from '../application/switcher.ts';
import type { Addressed, ListedWorkspace, Membership, SwitcherWorkspaces } from '../application/workspacePorts.ts';
import { RefusedError } from '../domain/recording.ts';
import { keptBy, type Bound, type Ctx } from './answering.ts';
import { isLocalCopy } from './hosts.ts';
import { isOfAnother, notMember } from './places.ts';
import type { Services, ServedWorkspaces } from './services.ts';

/** What acts on the whole copy, never on one workspace: its updates. */
const COPY_WIDE = '/api/updates';

/**
 * Whether the request is judged in the copy's first workspace, whoever it comes from.
 *
 * @remarks
 * On a server a person reaches what the whole copy shares as a member of its first workspace, unless the environment
 * names the copy's owner, who may be in none but another. On the copy's own machine every workspace manages the copy,
 * so there they reach it with their rights in the one they are in.
 */
function isOfFirst(c: Ctx, { namedOwner }: Pick<Services, 'namedOwner'>): boolean {
  const { path } = c.req;
  const isCopyWide = path === COPY_WIDE || path.startsWith(`${COPY_WIDE}/`);
  return isCopyWide && namedOwner === null && !isLocalCopy(c);
}

/**
 * Whether the person asks at the address of a workspace they are not in, or of another than these services hold (null:
 * the copy's own, whichever address it is asked at).
 *
 * @remarks
 * Somebody in no workspace got past the session guard to what is their own alone, which is no workspace's.
 */
function isRefusedAt(c: Ctx, services: Services | null): boolean {
  if (c.get('at') === undefined) return false;
  const where = c.get('chosen')?.where;
  if (where === 'nowhere') return false;
  return where !== 'here' || (services !== null && isOfAnother(c, services.workspace.held()?.id));
}

/** The services of the request's workspace, kept for the routes. */
function servedFrom(served: ServedWorkspaces): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const person = c.get('signedIn');
    if (person !== undefined) await served.first().workspace.heldAsKept();
    const isOwn = person !== undefined && !isOfFirst(c, served.first());
    const services = isOwn ? await served.forPerson(person.email, c.get('asked') ?? null) : served.first();
    if (person !== undefined && isRefusedAt(c, isOwn ? services : null)) return notMember(c);
    c.set('services', services);
    return next();
  };
}

/** Every request after this is served from its workspace. */
export function requestWorkspaceRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.use(servedFrom(served));
}

/**
 * The services of the workspace the request is served from.
 *
 * @throws Error when the route was added before the request's workspace was found: every route that reads a
 * workspace comes after it.
 */
export function servicesIn(c: Ctx): Services {
  return keptBy(c, 'services', "the guard that finds the request's workspace");
}

/** The one workspace these services hold, as the switcher meets it: no other is ever made beside it. */
class OneWorkspace implements SwitcherWorkspaces {
  readonly #services: Services;

  /** Over these services. */
  constructor(services: Services) {
    this.#services = services;
  }

  /** The workspace held, when it has this id, and the person's role in it when they are an active member. */
  async memberIn(id: string, email: string): Promise<Membership | null> {
    const workspace = this.#services.workspace.held();
    if (workspace?.id !== id) return null;
    return membershipOf(workspace, this.#services.team, email);
  }

  /** The workspace held as the person's list shows it, when it is among these; when they came in is not kept here. */
  async listedFor(ids: readonly string[], email: string): Promise<ListedWorkspace[]> {
    const held = this.#services.workspace.held();
    const place = held !== null && ids.includes(held.id) ? await this.memberIn(held.id, email) : null;
    if (place === null) return [];
    const people = await this.#services.team.members();
    return [{ ...place, members: people.filter(({ state }) => state === 'active').length, lastIn: null }];
  }

  /** Nothing is kept of who came in when. */
  cameIn(): Promise<void> {
    return Promise.resolve();
  }

  /**
   * The workspace held, the one a person may belong to here.
   *
   * @remarks
   * The switcher asks `memberIn` of each workspace listed, so whether the person is in it is checked there, once.
   */
  allOf(): Promise<readonly string[]> {
    const held = [this.#services.workspace.held()].filter((one) => one !== null);
    return Promise.resolve(held.map((one) => one.id));
  }

  /** No other is ever held beside it. */
  isOnly(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /** No address is free for a workspace that is never made. */
  isFree(): Promise<boolean> {
    return Promise.resolve(false);
  }

  /**
   * No workspace is made beside the one held.
   *
   * @throws RefusedError always.
   */
  make(): Promise<never> {
    return Promise.reject(new RefusedError('This copy serves one workspace'));
  }

  /**
   * Nor is one made while it holds none.
   *
   * @throws RefusedError always.
   */
  makeFirst(): Promise<never> {
    return this.make();
  }
}

/** The copy as one workspace: what serves a copy that holds only these services. */
export function oneWorkspace(services: Services): ServedWorkspaces {
  const switcher = new WorkspaceSwitcher(new OneWorkspace(services));
  const only = (): Promise<Services> => Promise.resolve(services);
  const enteredLast = (): Promise<Addressed | null> => {
    const held = services.workspace.held();
    return Promise.resolve(held === null ? null : { id: held.id, name: held.name, address: held.address });
  };
  const at = async (address: string): Promise<Addressed | null> => {
    const held = await enteredLast();
    return held?.address === address ? held : null;
  };
  const of = (id: string): Promise<Services | null> =>
    Promise.resolve(services.workspace.held()?.id === id ? services : null);
  const ways = { forPerson: only, forKey: only, registry: only };
  return { first: () => services, ...ways, at, enteredLast, of, switcher };
}
