// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One of the copy's workspaces as the running server holds it: its plan, money and team, made again whenever the
 * workspace changes; the demo made for whoever asked to start from the example, and caught up each later day it is read
 * on; the owner kept; the workspace deleted.
 *
 * @remarks
 * The copy holds each of its workspaces in one of these (`copyWorkspaces.ts`), its first one or none. A save is kept
 * with who made it and why, and the parts are made again over it. One change at a time: two who ask at once make one.
 */
import { DEMO_NAME, demoDraft, withTimeOff } from '../domain/demo.ts';
import { exampleCleared } from '../domain/example.ts';
import { Catching, catchUpDemo, demoBehind, demoProblems, fillDemo, undoneIfFailed, type Made } from './demo.ts';
import { exampleLeaving } from './example.ts';
import { TeamAccess } from './teamAccess.ts';
import type { Team } from '../domain/team.ts';
import { RefusedError } from '../domain/recording.ts';
import type { Newcomer } from '../domain/newcomers.ts';
import { nameAsStored } from '../domain/ownersAccount.ts';
import { deletable, roleIn, type Deleter, type Workspace } from '../domain/workspace.ts';
import type { WorkspaceDraft, WorkspaceRole } from '../domain/workspace.ts';
import type { SentChange } from '../domain/projectSent.ts';
import type { EditIfNeeded } from '../domain/ownersPlace.ts';
import { settingsSaved, type SettingsSaver } from '../domain/workspaceChange.ts';
import type { CopyDeps, Parts, Watcher } from './copyParts.ts';
import type { EntryDoor } from './entry.ts';
import type { AskedName, WorkspaceEntry } from './workspacePorts.ts';
import { Serial } from '@vikha/domain';

/** The copy's workspace, its parts, and what changes it. */
export class CopyWorkspace implements EntryDoor {
  readonly #deps: CopyDeps;
  readonly #watchers: Watcher[] = [];
  #workspace: Workspace | null;
  #parts: Parts;
  readonly #line = new Serial();
  /** The runs putting a demo in now: the plan read meanwhile is not caught up again. */
  readonly #catching = new Catching();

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
    if (this.#catching.isOn() || demoBehind(this.#workspace, upTo) === null) return;
    await this.#catching.run(() => this.#line.run(() => this.#caughtUpTo(upTo)));
  }

  /** The held demo, if still behind (the line may have deleted it), caught up: its books, time off, the day kept. */
  async #caughtUpTo(upTo: string): Promise<void> {
    const behind = demoBehind(this.#workspace, upTo);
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

  /** The workspace held now as its store has it at this moment; null when there is none. */
  async stored(): Promise<Workspace | null> {
    return this.#workspace === null ? null : this.#deps.store.byId(this.#workspace.id);
  }

  /** The workspace held, with the name another process, the command, gave back to its owner taken from the store. */
  async nameRead(): Promise<Workspace | null> {
    const held = this.#workspace;
    const stored = await this.stored();
    if (held !== null && this.#workspace === held) this.#workspace = nameAsStored(held, stored);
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

  /** A member came in: the first where there is no owner becomes it, unless another server named one: it is read. */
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
   * The demo workspace made here for the newcomer who asked for it, its owner: false when one is held already.
   *
   * @remarks
   * Made today, in the PM's seat of the invented studio, as the copy's first, or beside its others where this holds
   * one of them (#379), by the name and the address its maker asked for (#385); then filled over its parts.
   */
  welcome(newcomer: Newcomer, asked: AskedName = { name: DEMO_NAME, address: null }): Promise<boolean> {
    const { demo } = this.#deps;
    return this.#made(asked.address, () => {
      const made = this.#parts.clock.today();
      const draft = demoDraft(demo.team(made), newcomer, { name: asked.name, made, seat: demo.seat });
      return { draft, hold: (kept) => this.#filled(kept, { made, owner: newcomer.email }) };
    });
  }

  /** An empty copy's first workspace kept as this draft at this address, and held; false when the copy holds one. */
  start(draft: WorkspaceDraft, address: string | null): Promise<boolean> {
    return this.#made(address, () => ({ draft, hold: (kept) => this.#become(kept) }));
  }

  /** What is made, told at its turn, kept where no workspace is held, then held, undone when that fails; false when one is. */
  #made(address: string | null, asMade: () => Made): Promise<boolean> {
    return this.#line.run(async () => {
      if (this.#workspace !== null) return false;
      const { store, isBeside } = this.#deps;
      const { draft, hold } = asMade();
      const kept = await (isBeside === true ? store.keepBeside(draft, address) : store.keepFirst(draft, address));
      await (kept === null
        ? this.#become(await store.first())
        : undoneIfFailed(hold(kept), () => this.#undone(kept.id)));
      return kept !== null;
    });
  }

  /** The kept demo held once its owner chose where problems go, then filled. */
  async #filled(kept: Workspace, by: { readonly made: string; readonly owner: string }): Promise<void> {
    const { demo, members } = this.#deps;
    await this.#catching.run(async () => {
      await this.#edited(kept, ...demoProblems(by.owner));
      await fillDemo({ parts: this.parts(), content: demo, team: new TeamAccess(this, members), ...by });
    });
  }

  /** The workspace wiped with all it holds: the copy is empty, never another workspace held in its place. */
  async #undone(id: string): Promise<void> {
    await this.#deps.store.wipe(id);
    await this.#deps.files.dropTasks(id);
    await this.#become(null);
  }

  /**
   * Delete the workspace for good when its owner asks and names it, no other: whether it was the last, asked first.
   *
   * @throws NotOwnerError when someone else asks; RefusedError when the name is another or there is no workspace.
   */
  remove(asked: { readonly by: Deleter; readonly name: string }): Promise<boolean> {
    return this.#line.run(async () => {
      const workspace = this.#workspace;
      if (workspace === null) throw new RefusedError('This copy holds no workspace');
      deletable(workspace, asked);
      const isLast = await this.#deps.store.isOnly(workspace.id);
      await this.#undone(workspace.id);
      this.#deps.say(`Workspace ${workspace.id} deleted by its owner`);
      return isLast;
    });
  }

  /**
   * Keep the workspace's settings as a save from its window by this person sets them, logged with who and why, and hold it.
   *
   * @throws RefusedError when none is held; AddressTakenError when another has the address; what {@link settingsSaved} throws.
   */
  change(change: SentChange, entry: WorkspaceEntry, saver: SettingsSaver): Promise<Workspace> {
    return this.edit(settingsSaved(change, entry.by, saver), entry);
  }

  /**
   * Keep what the edit makes of the workspace held, logged, and hold it, its parts made again; nothing when it makes null.
   *
   * @throws RefusedError when there is no workspace; what the edit throws.
   */
  edit(edit: EditIfNeeded, entry: WorkspaceEntry): Promise<Workspace> {
    return this.#line.run(async () => this.#edited(await this.nameRead(), edit, entry));
  }

  /**
   * Delete the example the workspace started from, for good, when its owner asks: resolves with the workspace after it.
   *
   * @throws NotOwnerError when someone else asks; RefusedError when it holds no example.
   */
  async clearExample(by: string): Promise<Workspace> {
    const leaving = { by, today: this.#parts.clock.today(), caughtUpTo: this.#workspace?.settings.caughtUpTo };
    return this.edit(exampleCleared(by), exampleLeaving(this.#deps.demo, leaving));
  }

  /** The edit of this workspace kept and held, unless it answers null, for a run already in the line. */
  async #edited(held: Workspace | null, edit: EditIfNeeded, entry: WorkspaceEntry): Promise<Workspace> {
    if (held === null) throw new RefusedError('This copy holds no workspace');
    const next = edit(held, this.#parts.fixed);
    if (next === null) return held;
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
