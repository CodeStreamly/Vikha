// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A pull joined with one another server kept meanwhile over the same tasks: each task as whichever of the two read it
 * later has it, by the tracker's own stamp of its last change.
 *
 * @remarks
 * Both are told against the tasks they were made over: a task that was there and one of them no longer found is gone, a
 * task neither had before stays whichever of them found it.
 */
import type { CopiedTask, PullFound, Taking } from '../../application/taskCopyPorts.ts';
import type { JiraCache } from './cache.ts';
import { stateIn, type CacheState } from './cacheState.ts';
import type { SiteProjects } from './tasks.ts';

/** What a pull that stands in the folder was made over, by its number and its state, and the tasks it brought itself. */
export interface MadeOver {
  readonly pull: number;
  readonly state: CacheState;
  readonly brought: readonly string[];
}

/** The «updated» stamps of the state, by the items' keys. */
function stampsIn({ updated }: CacheState): Map<string, string> {
  return new Map(Object.entries(updated ?? {}));
}

/** Whether both read the same projects of the same site, and the same of each item, so their items may stand together. */
function isAlike(one: CacheState, other: CacheState): boolean {
  const told = ({ projects, chosen, schema, fields }: CacheState): string =>
    JSON.stringify([projects?.site, chosen, schema, fields]);
  return told(one) === told(other);
}

/** Whether a change stamped so came after the other: by the moment it names, by its text where it names none. */
function isLater(stamp: string, other: string): boolean {
  const [at, than] = [Date.parse(stamp), Date.parse(other)];
  return [at, than].includes(Number.NaN) ? stamp > other : at > than;
}

/** What tells the projects after both: as the pull kept first decided it, their names as this one read them. */
function projectsOf(mine: SiteProjects | undefined, theirs: SiteProjects | undefined): SiteProjects | undefined {
  if (mine === undefined || theirs === undefined) return mine;
  const named = { names: { ...theirs.names, ...mine.names }, own: { ...theirs.own, ...mine.own } };
  return { ...mine, ...named, ways: { ...mine.ways, ...theirs.ways } };
}

/** What the site told of itself to both pulls: its projects, and its statuses as this one read them. */
function siteOf(mine: CacheState, theirs: CacheState): Pick<CacheState, 'projects' | 'statuses'> {
  return { projects: projectsOf(mine.projects, theirs.projects), statuses: { ...theirs.statuses, ...mine.statuses } };
}

/** Whether the pull kept tells of every status this one read. */
function isTelling({ statuses: theirs = {} }: CacheState, { statuses: mine = {} }: CacheState): boolean {
  return Object.keys(mine).every((id) => Object.hasOwn(theirs, id));
}

/** The pull in the folder being joined with the last one kept. */
export class Joining implements Taking<MadeOver | null> {
  readonly #folder: JiraCache;
  readonly #before: ReadonlyMap<string, string>;
  readonly #mine: CacheState;
  readonly #found: PullFound;
  readonly #theirs: CacheState;
  readonly #isAlike: boolean;
  readonly #stamps: Map<string, string>;
  readonly #brought: Set<string>;

  /** Begun: what the other pull no longer found is forgotten; where the two cannot stand together, this one stays whole. */
  constructor(folder: JiraCache, over: MadeOver, found: PullFound) {
    this.#folder = folder;
    this.#before = stampsIn(over.state);
    this.#mine = folder.state();
    this.#found = found;
    this.#theirs = stateIn(found.state);
    this.#isAlike = found.pull > over.pull && isAlike(this.#mine, this.#theirs);
    this.#stamps = stampsIn(this.#mine);
    this.#brought = new Set(this.#isAlike ? over.brought : folder.keys());
    if (this.#isAlike) this.#forgetGone(new Set(found.keys));
  }

  /** Some of the tasks the other pull brought, each taken unless this one changed it later or found it gone. */
  take(tasks: readonly CopiedTask[]): void {
    if (!this.#isAlike) return;
    const theirs = stampsIn(this.#theirs);
    for (const { key, body } of tasks) {
      const [mine, stamp] = [this.#stamps.get(key), theirs.get(key)];
      if (stamp === undefined || (mine === undefined ? this.#before.has(key) : isLater(mine, stamp))) continue;
      this.#folder.saveText(body);
      this.#stamps.set(key, stamp);
      this.#brought.delete(key);
    }
  }

  /**
   * The folder's state after both pulls: this one made over the other, to be kept again; null where nothing of it is
   * left to keep (it brought no task, found none gone that the other has, and read no status the other does not tell),
   * and the folder stands at the other.
   */
  done(): MadeOver | null {
    const { pull, keys } = this.#found;
    const joined = {
      ...this.#mine,
      updated: Object.fromEntries(this.#stamps),
      ...(this.#isAlike ? siteOf(this.#mine, this.#theirs) : {}),
    };
    const isSame = this.#brought.size === 0 && this.#folder.keys().length === keys.length;
    const isTheirs = isSame && isTelling(this.#theirs, joined);
    this.#folder.writeState(isTheirs ? { ...joined, kept: pull } : joined);
    return isTheirs ? null : { pull, state: this.#theirs, brought: [...this.#brought] };
  }

  /** Forget each task that was there before both pulls and the other no longer found. */
  #forgetGone(theirs: ReadonlySet<string>): void {
    for (const key of this.#folder.keys()) {
      if (theirs.has(key) || !this.#before.has(key)) continue;
      this.#folder.drop(key);
      this.#stamps.delete(key);
      this.#brought.delete(key);
    }
  }
}
