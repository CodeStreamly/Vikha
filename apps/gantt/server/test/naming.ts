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
import type { EnteredNames, KeptName } from '../src/application/signInPorts.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { CopyWorkspace } from '../src/application/workspace.ts';
import { memberByEmail, teamFrom } from '../src/domain/team.ts';
import type { Workspace } from '../src/domain/workspace.ts';
import { MemoryMembers, openCopy, type MemoryCopy } from './copying.ts';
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

  /** Every name kept, the first first. */
  all(): Promise<KeptName[]> {
    return Promise.resolve([...this.kept.values()]);
  }
}

/**
 * A copy that holds this one workspace, as entering by name meets it: a person belongs when they are an active member
 * of it; a newcomer owns it when nobody does, or gets the demo in it when it is empty.
 */
function oneCopy(copy: CopyWorkspace, names: EnteredNames = new MemoryEnteredNames()): NamedCopy {
  const team = new TeamAccess(copy, new MemoryMembers());
  const belongs = async (email: string): Promise<boolean> => (await team.memberOf(email))?.state === 'active';
  return {
    names,
    belongs,
    welcome: async (newcomer) => {
      await copy.enter(newcomer.email);
      if (!(await belongs(newcomer.email))) await copy.welcome(newcomer);
    },
  };
}

/** Entering by name the copy that holds this one workspace. */
export function makeEntry(copy: CopyWorkspace, names?: EnteredNames): EntryService {
  return new EntryService(copy, oneCopy(copy, names));
}

/** Whether the workspace is this email's: they own it, or its team names them. */
function isTheirs(workspace: Workspace, email: string): boolean {
  const { settings } = workspace;
  return settings.owner === email || memberByEmail(teamFrom(settings.team ?? {}), email) !== null;
}

/** Who belongs where, read from every workspace of the store, the owned ones first. */
class StoreBelonging extends MemoryBelonging {
  readonly #store: MemoryWorkspaces;

  /** Over this store. */
  constructor(store: MemoryWorkspaces) {
    super();
    this.#store = store;
  }

  /** Every workspace the person belongs to, the ones they own first. */
  override allOf(email: string): Promise<string[]> {
    const all = [this.#store.kept, ...this.#store.beside].filter((one) => one !== null);
    const theirs = all.filter((one) => isTheirs(one, email.toLowerCase()));
    const owned = theirs.filter((one) => one.settings.owner === email.toLowerCase());
    return Promise.resolve([...owned, ...theirs.filter((one) => !owned.includes(one))].map((one) => one.id));
  }
}

/** The copy's workspaces over memory, entering by name, the names and the days people came in kept, and the copy's first. */
export interface NamedMemoryCopy {
  readonly workspaces: CopyWorkspaces;
  readonly names: MemoryEnteredNames;
  readonly visits: MemoryVisits;
  readonly first: MemoryCopy;
  /** Entering by name, served from this workspace. */
  readonly entryIn: (held: CopyWorkspace) => EntryService;
}

/** The copy's workspaces over memory, holding the store's (none by default), each beside the first opened as named. */
export async function openNamedCopy(store = new MemoryWorkspaces()): Promise<NamedMemoryCopy> {
  const first = await openCopy(store);
  const belonging = new StoreBelonging(store);
  const open = (workspace: Workspace | null): Promise<CopyWorkspace> =>
    CopyWorkspace.open({ ...first.deps, belonging, isBeside: true }, workspace);
  const teamOf = (held: CopyWorkspace): TeamAccess => new TeamAccess(held, first.members);
  const [names, visits] = [new MemoryEnteredNames(), new MemoryVisits()];
  const workspaces = new CopyWorkspaces(first.copy, makeOpening({ store, belonging, open, teamOf, visits }));
  const named: NamedCopy = {
    names,
    belongs: (email) => workspaces.belongs(email),
    welcome: (newcomer) => workspaces.welcome(newcomer),
  };
  return { workspaces, names, visits, first, entryIn: (held) => new EntryService(held, named) };
}
