// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace as the running server holds it: its plan, money and team, made again whenever the workspace
 * changes; the demo made for the first person into an empty copy; the owner kept; the workspace deleted.
 *
 * @remarks
 * A copy holds one workspace or none. With none (a new install, or after a delete) nobody is on its team, and the
 * first person who signs in by a way the copy offers gets the demo workspace, the invented studio filled in through
 * the use cases (`demo.ts`), as its owner. A delete removes the workspace and all its data for good and leaves the copy empty; nothing makes a
 * workspace again but the next such sign-in. One change at a time: two first sign-ins make one demo.
 */
import { demoDraft, type Newcomer } from '../domain/demo.ts';
import { fillDemo } from './demo.ts';
import { TeamAccess } from './teamAccess.ts';
import type { Team } from '../domain/team.ts';
import { RefusedError } from '../domain/recording.ts';
import { deletable, roleIn, type Deleter, type Workspace, type WorkspaceRole } from '../domain/workspace.ts';
import type { CostsService, PaymentsService } from './money.ts';
import type { Clock, TeamSource } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { EntryDoor } from './entry.ts';
import type { DemoContent, MembersStore, WorkspaceFiles, Workspaces } from './workspacePorts.ts';
import { Serial } from '@vikha/domain';

/** What follows the workspace: its plan, money and team, whether its tracker can be pulled, its time zone and clock. */
export interface Parts {
  readonly plans: PlanService;
  readonly money: PaymentsService;
  readonly costs: CostsService;
  readonly team: TeamSource;
  readonly isTrackerSet: boolean;
  readonly zone: string;
  readonly clock: Clock;
}

/**
 * What the copy's workspace is kept with: the store, the files beside it, the studio a demo is filled with, its
 * members, how its parts are made, where it logs.
 */
interface CopyDeps {
  readonly store: Workspaces;
  readonly files: WorkspaceFiles;
  readonly demo: DemoContent;
  readonly members: MembersStore;
  /** The parts over this workspace, or over none. */
  readonly partsOf: (workspace: Workspace | null) => Promise<Parts>;
  /** One line to the server's log. */
  readonly say: (line: string) => void;
}

/** What hears the parts made again. */
type Watcher = (parts: Parts) => Promise<void>;

/** The copy's workspace, its parts, and what changes it. */
export class CopyWorkspace implements EntryDoor {
  readonly #deps: CopyDeps;
  readonly #watchers: Watcher[] = [];
  #workspace: Workspace | null;
  #parts: Parts;
  readonly #line = new Serial();

  /** Over these dependencies, holding this workspace and its parts. */
  private constructor(deps: CopyDeps, workspace: Workspace | null, parts: Parts) {
    this.#deps = deps;
    this.#workspace = workspace;
    this.#parts = parts;
  }

  /** The copy holding this workspace (none: null), its parts made. */
  static async open(deps: CopyDeps, workspace: Workspace | null): Promise<CopyWorkspace> {
    return new CopyWorkspace(deps, workspace, await deps.partsOf(workspace));
  }

  /** The parts of the workspace held now. */
  parts(): Parts {
    return this.#parts;
  }

  /** A clock that always reads the time of the workspace held now, so what runs on a schedule follows a change. */
  clock(): Clock {
    return { today: () => this.#parts.clock.today(), minute: () => this.#parts.clock.minute() };
  }

  /** Hear the parts each time they are made again, from now on. */
  watch(watcher: Watcher): void {
    this.#watchers.push(watcher);
  }

  /** The workspace held now; null when the copy holds none. */
  held(): Workspace | null {
    return this.#workspace;
  }

  /** Whether the copy holds no workspace. */
  isEmpty(): boolean {
    return this.#workspace === null;
  }

  /** The team people are admitted by: nobody in an empty copy. */
  team(): Promise<Team> {
    return this.parts().team.read();
  }

  /** The person's role in the workspace. */
  roleOf(email: string): WorkspaceRole {
    return this.#workspace === null ? 'member' : roleIn(this.#workspace.settings, email);
  }

  /**
   * A member came in: the first one into a workspace with no owner becomes it.
   *
   * @remarks
   * The store keeps an owner only where there is none, so when another server made someone the owner first, that one
   * stays and the workspace held here is read again.
   */
  enter(email: string): Promise<void> {
    return this.#line.run(async () => {
      const workspace = this.#workspace;
      if (workspace === null || workspace.settings.owner !== undefined) return;
      const isKept = await this.#deps.store.keepOwner(workspace.id, email);
      this.#workspace = isKept
        ? { ...workspace, settings: { ...workspace.settings, owner: email.toLowerCase() } }
        : await this.#deps.store.first();
    });
  }

  /**
   * The newcomer into an empty copy gets the demo workspace as its owner: false when the copy holds one already.
   *
   * @remarks
   * Made today, in the PM's seat of the invented studio; its parts are made over it, then its payments, procurements
   * and members put in through their use cases, placed against its plan.
   */
  welcome(newcomer: Newcomer): Promise<boolean> {
    return this.#line.run(async () => {
      if (this.#workspace !== null) return false;
      const { store, demo } = this.#deps;
      const made = this.#parts.clock.today();
      const kept = await store.keepFirst(demoDraft(demo.team(made), newcomer, { made, seat: demo.seat }));
      if (kept === null) {
        await this.#become(await store.first());
        return false;
      }
      try {
        await this.#filled(kept, { made, owner: newcomer.email });
      } catch (error) {
        await this.#undone().catch((undoing: unknown) => {
          throw new AggregateError([error, undoing], 'The demo failed and could not be undone');
        });
        throw error;
      }
      return true;
    });
  }

  /** The kept demo held, then filled through the use cases as its owner. */
  async #filled(kept: Workspace, by: { readonly made: string; readonly owner: string }): Promise<void> {
    const { demo, members } = this.#deps;
    await this.#become(kept);
    await fillDemo({ parts: this.parts(), content: demo, team: new TeamAccess(this, members), ...by });
  }

  /** Everything a half-made demo left wiped, so the copy is empty again. */
  async #undone(): Promise<void> {
    await this.#deps.store.wipe();
    await this.#deps.files.dropTasks();
    await this.#become(null);
  }

  /**
   * Delete the workspace and all its data for good, when its owner asks and names it; the copy is empty after.
   *
   * @throws NotOwnerError when someone else asks; RefusedError when the name is another or there is no workspace.
   */
  remove(asked: { readonly by: Deleter; readonly name: string }): Promise<void> {
    return this.#line.run(async () => {
      const workspace = this.#workspace;
      if (workspace === null) throw new RefusedError('This copy holds no workspace');
      deletable(workspace, asked);
      await this.#undone();
      this.#deps.say(`Workspace ${workspace.id} deleted by its owner`);
    });
  }

  /** Hold this workspace: its parts made again, and every watcher told. */
  async #become(workspace: Workspace | null): Promise<void> {
    this.#workspace = workspace;
    const parts = await this.#deps.partsOf(workspace);
    this.#parts = parts;
    for (const watcher of this.#watchers) await watcher(parts);
  }
}

/** What runs on a schedule reads through: the plan's refresh and last pull, and the time zone, of the workspace held. */
interface Following {
  readonly refresh: () => Promise<unknown>;
  readonly pulledAt: () => Promise<string>;
  readonly zone: () => string;
}

/** The plan and zone of whichever workspace the copy holds at each call, so a change reaches the schedules at once. */
export function following(copy: CopyWorkspace): Following {
  return {
    refresh: () => copy.parts().plans.refresh(),
    pulledAt: () => copy.parts().plans.pulledAt(),
    zone: () => copy.parts().zone,
  };
}
