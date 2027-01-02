// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name, over memory (#379): the names kept, a copy that holds one workspace,
 * and a copy whose workspaces sit beside each other as the server holds them.
 *
 * @remarks
 * The copy beside is the copy over memory (`copying.ts`) with every workspace in one store: a person belongs where
 * they own a workspace or are on its team, as the database finds them.
 */
import { CopyWorkspaces } from '../src/application/copyWorkspaces.ts';
import { EntryService, type NamedCopy } from '../src/application/entry.ts';
import type { SeatsRead } from '../src/application/listPorts.ts';
import type { EnteredNames, KeptName } from '../src/application/signInPorts.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { CopyWorkspace } from '../src/application/workspace.ts';
import { WorkspaceSwitcher } from '../src/application/switcher.ts';
import type { Addressed } from '../src/application/workspacePorts.ts';
import type { SignInNow } from '../src/domain/accountAlone.ts';
import type { Newcomer } from '../src/domain/newcomers.ts';
import { roleIn, type Workspace } from '../src/domain/workspace.ts';
import { oneWorkspace } from '../src/interface/requestWorkspace.ts';
import type { Services, ServedWorkspaces } from '../src/interface/services.ts';
import { keyServed } from './agentKeys.ts';
import { openCopy, type MemoryCopy } from './copying.ts';
import { isNamedIn, MemoryMembers } from './memoryMembers.ts';
import { MemorySeats } from './memorySeats.ts';
import { makeOpening, MemoryBelonging, MemoryVisits, MemoryWorkspaces } from './memoryWorkspaces.ts';

/** The names kept in memory, in the order they were entered. */
export class MemoryEnteredNames implements EnteredNames {
  readonly kept = new Map<string, KeptName>();

  /** The name kept under this key. */
  byKey(key: string): Promise<KeptName | null> {
    return Promise.resolve(this.kept.get(key) ?? null);
  }

  /** The name kept, unless its key or its address is taken. */
  keep(key: string, entered: KeptName): Promise<KeptName | null> {
    const isTaken = this.kept.has(key) || [...this.kept.values()].some((one) => one.email === entered.email);
    if (isTaken) return Promise.resolve(null);
    this.kept.set(key, entered);
    return Promise.resolve(entered);
  }

  /** The name with this address kept no more. */
  drop(email: string): Promise<void> {
    for (const [key, kept] of this.kept) if (kept.email === email) this.kept.delete(key);
    return Promise.resolve();
  }

  /** Every name kept, the first first, as of names that never came in: no visit is known here. */
  all(): Promise<KeptName[]> {
    return Promise.resolve([...this.kept.values()]);
  }
}

/**
 * A copy that holds this one workspace, as entering by name meets it: a person belongs when they are an active member
 * of it; a newcomer owns it when nobody does.
 */
function oneCopy(copy: CopyWorkspace, names: EnteredNames = new MemoryEnteredNames()): NamedCopy {
  const team = new TeamAccess(copy, new MemoryMembers());
  const belongs = async (email: string): Promise<boolean> => (await team.memberOf(email))?.state === 'active';
  return {
    names,
    belongs,
    isIn: (_, email) => belongs(email),
    isShut: () => Promise.resolve(false),
    holdsNone: () => Promise.resolve(copy.isEmpty()),
    claim: (email) => copy.enter(email),
  };
}

/** Entering by name the copy that holds this one workspace. */
export function makeEntry(copy: CopyWorkspace, names?: EnteredNames): EntryService {
  return new EntryService(copy, oneCopy(copy, names));
}

/** This name entered into the copy of one workspace, and the example started there as its owner. */
export async function enteredStarting({ copy }: MemoryCopy, name: string): Promise<void> {
  const kept = await makeEntry(copy).enter(name);
  await copy.welcome({ id: kept.email, ...kept });
}

/** Who belongs where, read from every workspace of the store and its members' rows, the owned ones first. */
class StoreBelonging extends MemoryBelonging {
  readonly #store: MemoryWorkspaces;
  readonly #members: MemoryMembers;
  /** Whose workspaces were looked for among all the copy's, one entry each time. */
  readonly sought: string[] = [];

  /** Over this store and these members. */
  constructor(store: MemoryWorkspaces, members: MemoryMembers) {
    super();
    [this.#store, this.#members] = [store, members];
  }

  /** Every workspace the person belongs to, the ones they own first. */
  override async allOf(email: string): Promise<string[]> {
    const address = email.toLowerCase();
    this.sought.push(address);
    const all = [this.#store.kept, ...this.#store.beside].filter((one) => one !== null);
    const owned = all.filter((one) => roleIn(one.settings, address) === 'owner');
    const others = all.filter((one) => !owned.includes(one));
    const isIn = await Promise.all(others.map((one) => isNamedIn(this.#members, one, address)));
    return [...owned, ...others.filter((_, at) => isIn[at])].map((one) => one.id);
  }

  /** Whether the person owns this workspace or is in it, no other looked at. */
  override async isIn(id: string, email: string): Promise<boolean> {
    const address = email.toLowerCase();
    const one = await this.#store.byId(id);
    return one !== null && (roleIn(one.settings, address) === 'owner' || isNamedIn(this.#members, one, address));
  }
}

/**
 * The copy's workspaces over memory, entering by name, the names and the days people came in kept, and the copy's
 * first.
 */
export interface NamedMemoryCopy {
  readonly workspaces: CopyWorkspaces;
  readonly names: MemoryEnteredNames;
  readonly visits: MemoryVisits;
  readonly belonging: StoreBelonging;
  readonly first: MemoryCopy;
  /** Entering by name, served from this workspace. */
  readonly entryIn: (held: CopyWorkspace) => EntryService;
  /** Who is in this workspace. */
  readonly teamOf: (held: CopyWorkspace) => TeamAccess;
}

/**
 * The copy's workspaces over memory, holding the store's (none by default), each beside the first opened as named; its
 * sign-in as `signInNow` tells it, or not told.
 */
export async function openNamedCopy(
  store = new MemoryWorkspaces(),
  signInNow?: () => SignInNow,
): Promise<NamedMemoryCopy> {
  const first = await openCopy(store);
  const belonging = new StoreBelonging(store, first.members);
  const open = (workspace: Workspace | null): Promise<CopyWorkspace> =>
    CopyWorkspace.open({ ...first.deps, belonging, isBeside: true }, workspace);
  const teamOf = (held: CopyWorkspace, seats?: SeatsRead): TeamAccess =>
    new TeamAccess(held, first.members, { signInNow, seats });
  const [names, visits] = [new MemoryEnteredNames(), new MemoryVisits()];
  const seats = new MemorySeats({ store, members: first.members, visits });
  const workspaces = new CopyWorkspaces(first.copy, makeOpening({ store, belonging, open, teamOf, visits, seats }));
  const named: NamedCopy = {
    names,
    belongs: (email, at) => workspaces.belongs(email, at),
    isIn: (id, email) => workspaces.isIn(id, email),
    isShut: (email) => workspaces.isShut(email),
    holdsNone: () => workspaces.holdsNone(),
    claim: (email) => workspaces.claim(email),
  };
  return { workspaces, names, visits, belonging, first, entryIn: (held) => new EntryService(held, named), teamOf };
}

/** The demo made for this person, their own, as the steps make it from the example: the workspace. */
export function demoMadeFor({ workspaces }: Pick<NamedMemoryCopy, 'workspaces'>, maker: Newcomer): Promise<Addressed> {
  return workspaces.make(maker, { name: 'Demo', address: null, start: 'example' });
}

/** This name entered into the copy, with a demo of its own made through the steps: the name as kept. */
export async function enteredOwning(named: NamedMemoryCopy, name: string): Promise<KeptName> {
  const kept = await named.entryIn(named.first.copy).enter(name);
  await demoMadeFor(named, { id: kept.email, ...kept });
  return kept;
}

/** The copy's workspaces as a server over these services serves them, each with its own parts, team and entry. */
export function servedOver(base: Services, named: NamedMemoryCopy): ServedWorkspaces {
  const servicesOf = (held: CopyWorkspace): Services => {
    const { plans: plan, money, costs, projects, tasks, work, decisions, ...theirs } = held.parts();
    const { profiles, timeOff, cards, notes } = theirs;
    const parts = { ...{ plan, money, costs, projects, tasks, work, decisions }, profiles, timeOff, cards, notes };
    const team = named.teamOf(held);
    const { agentKey } = keyServed(held, base.agentKeys, team);
    return { ...base, ...parts, workspace: held, team, entry: named.entryIn(held), agentKey };
  };
  const { store } = named.first;
  const oldest = async (): Promise<CopyWorkspace | null> => {
    const beside = named.workspaces.first().isEmpty() ? store.beside[0] : undefined;
    return beside === undefined ? null : named.workspaces.of(beside.id);
  };
  return {
    ...oneWorkspace(base),
    first: () => servicesOf(named.workspaces.first()),
    at: (address) => Promise.resolve([store.kept, ...store.beside].find((one) => one?.address === address) ?? null),
    enteredLast: () => Promise.resolve([store.kept, ...store.beside].find((one) => one !== null) ?? null),
    forPerson: async (email, asked) => servicesOf(await named.workspaces.forPerson(email, asked)),
    of: async (id) => {
      const held = await named.workspaces.of(id);
      return held === null ? null : servicesOf(held);
    },
    registry: async () => servicesOf((await oldest()) ?? named.workspaces.first()),
    switcher: new WorkspaceSwitcher(named.workspaces),
  };
}
