// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One of the copy's workspaces as the running server holds it: its plan, money and team, made again whenever the
 * workspace changes; the demo made for the first person into an empty copy, and caught up each later day it is read
 * on; the owner kept; the workspace deleted.
 *
 * @remarks
 * The copy holds each of its workspaces in one of these (`copyWorkspaces.ts`); the copy's first holds one or none.
 * With none, the first person who signs in gets the demo (`demo.ts`), as its owner. A save of its settings is kept with
 * who made it and why, and its parts are made again over it. One change at a time: two first sign-ins make one demo.
 */
import { behindDay, DEMO_NAME, demoDraft, withTimeOff, type Newcomer } from '../domain/demo.ts';
import { exampleCleared } from '../domain/example.ts';
import { catchUpDemo, demoProblems, fillDemo } from './demo.ts';
import { exampleLeaving } from './example.ts';
import { TeamAccess } from './teamAccess.ts';
import type { Team } from '../domain/team.ts';
import { RefusedError } from '../domain/recording.ts';
import { deletable, roleIn, type Deleter, type Workspace, type WorkspaceRole } from '../domain/workspace.ts';
import { settingsSaved, type WorkspaceEdit } from '../domain/workspaceChange.ts';
import type { CopyDeps, Parts, Watcher } from './copyParts.ts';
import type { EntryDoor } from './entry.ts';
import type { AskedName, WorkspaceEntry } from './workspacePorts.ts';
import { Serial, type Access, type WorkspaceChange } from '@vikha/domain';

/** The copy's workspace, its parts, and what changes it. */
export class CopyWorkspace implements EntryDoor {
  readonly #deps: CopyDeps;
  readonly #watchers: Watcher[] = [];
  #workspace: Workspace | null;
  #parts: Parts;
  readonly #line = new Serial();
  /** How many runs are putting a demo in now: the plan read meanwhile is not caught up again. */
  #catchings = 0;

  /** Over these dependencies, holding this workspace and its parts, their plan catching a demo up before each read. */
  private constructor(deps: CopyDeps, workspace: Workspace | null, parts: Parts) {
    this.#deps = deps;
    this.#workspace = workspace;
    this.#parts = parts;
    parts.plans.openWith(() => this.caughtUp());
  }

  /** The copy holding this workspace (none: null), its parts made. */
  static async open(deps: CopyDeps, workspace: Workspace | null): Promise<CopyWorkspace> {
    return new CopyWorkspace(deps, workspace, await deps.partsOf(workspace));
  }

  /** A demo read on a later day than it was caught up to gets the studio's days between; anything else stays as it is. */
  async caughtUp(): Promise<void> {
    const upTo = this.#parts.clock.today();
    if (this.#catchings > 0 || this.#behind(upTo) === null) return;
    await this.#catching(() => this.#line.run(() => this.#caughtUpTo(upTo)));
  }

  /** Run this while a demo is put in, so the plan it reads is not caught up again meanwhile, nor in an outer run. */
  async #catching(run: () => Promise<void>): Promise<void> {
    this.#catchings += 1;
    try {
      await run();
    } finally {
      this.#catchings -= 1;
    }
  }

  /** The demo held and the day it was caught up to, when it is behind the day; null for any other workspace. */
  #behind(upTo: string): { readonly workspace: Workspace; readonly after: string } | null {
    const workspace = this.#workspace;
    if (workspace === null) return null;
    const after = behindDay(workspace.settings, upTo);
    return after === null ? null : { workspace, after };
  }

  /** The held demo, if still behind (the line may have deleted it), caught up: its books, time off, the day kept. */
  async #caughtUpTo(upTo: string): Promise<void> {
    const behind = this.#behind(upTo);
    if (behind === null) return;
    const { workspace, after } = behind;
    const { store, demo } = this.#deps;
    const admitting = { team: new TeamAccess(this, this.#deps.members), owner: workspace.settings.owner };
    await catchUpDemo({ parts: this.#parts, content: demo, span: { after, upTo } }, admitting);
    const team = withTimeOff(workspace.settings.team ?? {}, demo.team(upTo));
    await store.keepTeam(workspace.id, team);
    await store.keepCaughtUp(workspace.id, upTo);
    this.#workspace = { ...workspace, settings: { ...workspace.settings, team, caughtUpTo: upTo } };
    await this.#parts.plans.refresh();
  }

  /** The parts of the workspace held now. */
  parts(): Parts {
    return this.#parts;
  }

  /** Hear the parts each time they are made again, from now on. */
  watch(watcher: Watcher): void {
    this.#watchers.push(watcher);
  }

  /** The workspace held now; null when the copy holds none. */
  held(): Workspace | null {
    return this.#workspace;
  }

  /** Resolves once a change being kept now, if any, is held with its parts made again. */
  settled(): Promise<void> {
    return this.#line.run(() => Promise.resolve());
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
   * A member came in: the first one into a workspace with no owner becomes it, unless another server made someone the
   * owner first: that one stays, and the workspace is read again.
   */
  enter(email: string): Promise<void> {
    return this.#line.run(async () => {
      const workspace = this.#workspace;
      if (workspace === null || workspace.settings.owner !== undefined) return;
      const isKept = await this.#deps.store.keepOwner(workspace.id, email);
      this.#workspace = isKept
        ? { ...workspace, settings: { ...workspace.settings, owner: email.toLowerCase() } }
        : await this.#deps.store.byId(workspace.id);
    });
  }

  /**
   * The newcomer into an empty copy gets the demo workspace as its owner: false when the copy holds one already.
   *
   * @remarks
   * Made today, in the PM's seat of the invented studio, as the copy's first, or beside its others where this holds
   * one of them (#379), then by the name and the address its maker asked for (#385); then filled over its parts.
   */
  welcome(newcomer: Newcomer, asked: AskedName = { name: DEMO_NAME, address: null }): Promise<boolean> {
    return this.#line.run(async () => {
      if (this.#workspace !== null) return false;
      const { store, demo, isBeside } = this.#deps;
      const made = this.#parts.clock.today();
      const draft = demoDraft(demo.team(made), newcomer, { name: asked.name, made, seat: demo.seat });
      const kept = isBeside === true ? await store.keepBeside(draft, asked.address) : await store.keepFirst(draft);
      if (kept === null) {
        await this.#become(await store.first());
        return false;
      }
      try {
        await this.#filled(kept, { made, owner: newcomer.email });
      } catch (error) {
        await this.#undone(kept.id).catch((undoing: unknown) => {
          throw new AggregateError([error, undoing], 'The demo failed and could not be undone');
        });
        throw error;
      }
      return true;
    });
  }

  /** The kept demo held once its owner chose where problems go, then filled; a plan read meanwhile waits on no catch-up. */
  async #filled(kept: Workspace, by: { readonly made: string; readonly owner: string }): Promise<void> {
    const { demo, members } = this.#deps;
    const team = new TeamAccess(this, members);
    await this.#catching(async () => {
      await this.#edited(kept, ...demoProblems(by.owner));
      await fillDemo({ parts: this.parts(), content: demo, team, ...by });
    });
  }

  /** The workspace wiped with all it holds: the copy is empty, never another workspace held in its place. */
  async #undone(id: string): Promise<void> {
    await this.#deps.store.wipe(id);
    await this.#deps.files.dropTasks(id);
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
      await this.#undone(workspace.id);
      this.#deps.say(`Workspace ${workspace.id} deleted by its owner`);
    });
  }

  /**
   * Keep the workspace's settings as a save from its window by one who sees these projects sets them, logged with who and why, and hold it.
   *
   * @throws RefusedError when there is no workspace, or the change sets what the copy's environment sets;
   * NotOwnerError when someone but the owner points time off at another calendar or gives another address;
   * AddressTakenError when the address is another workspace's or kept for Vikha.
   */
  change(change: WorkspaceChange, entry: WorkspaceEntry, projects: Access['projects']): Promise<Workspace> {
    return this.edit(settingsSaved(change, entry.by, projects), entry);
  }

  /**
   * Keep the workspace as the edit makes it from the one held, logged, and hold it, its parts made again.
   *
   * @throws RefusedError when there is no workspace; what the edit throws.
   */
  edit(edit: WorkspaceEdit, entry: WorkspaceEntry): Promise<Workspace> {
    return this.#line.run(() => this.#edited(this.#workspace, edit, entry));
  }

  /**
   * Delete the example the workspace started from, for good, when its owner asks: resolves with the workspace after it.
   *
   * @throws NotOwnerError when someone else asks; RefusedError when it holds no example.
   */
  async clearExample(by: string): Promise<Workspace> {
    const { caughtUpTo } = this.#workspace?.settings ?? {};
    const leaving = { by, today: this.#parts.clock.today(), caughtUpTo };
    return this.edit(exampleCleared(by), exampleLeaving(this.#deps.demo, leaving));
  }

  /** The edit of this workspace kept and held as {@link CopyWorkspace.edit} does, for a run already in the line. */
  async #edited(held: Workspace | null, edit: WorkspaceEdit, entry: WorkspaceEntry): Promise<Workspace> {
    if (held === null) throw new RefusedError('This copy holds no workspace');
    const next = edit(held, this.#parts.fixed);
    await this.#deps.store.keepChange(next, entry);
    await this.#become(next);
    return next;
  }

  /** Hold this workspace: its parts made again, and every watcher told. */
  async #become(workspace: Workspace | null): Promise<void> {
    this.#workspace = workspace;
    const parts = await this.#deps.partsOf(workspace);
    parts.plans.openWith(() => this.caughtUp());
    this.#parts = parts;
    for (const watcher of this.#watchers) await watcher(parts);
  }
}
