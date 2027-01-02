// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One of the copy's workspaces as the running server holds it: its plan, money and team, made again whenever the
 * workspace changes; the demo made for whoever asked to start from the example, and caught up each later day it is read
 * on; the owner kept; the workspace deleted.
 *
 * @remarks
 * The copy holds one of these for each (`copyWorkspaces.ts`). One change at a time: two who ask at once make one.
 *
 * @security whoever saves a workspace's settings or deletes it - judged by the rights and the owner of the workspace as
 * it is kept then
 *
 * @invariant A change is made of the workspace as its store has it at that moment, never of the one held: another server
 * may have changed it since (`heldWorkspace.ts`).
 */
import { DEMO_NAME, demoDraft } from '../domain/demo.ts';
import { exampleCleared } from '../domain/example.ts';
import { undoneIfFailed, type Made } from './demo.ts';
import { exampleLeaving } from './example.ts';
import { TeamAccess } from './teamAccess.ts';
import type { Team } from '../domain/team.ts';
import { RefusedError } from '../domain/recording.ts';
import type { Newcomer } from '../domain/newcomers.ts';
import type { OwnedWorkspace } from '../domain/ownerAddresses.ts';
import { nameAsStored } from '../domain/ownersAccount.ts';
import { deletable, roleIn, type Deleter, type Workspace } from '../domain/workspace.ts';
import type { WorkspaceDraft, WorkspaceRole } from '../domain/workspace.ts';
import type { SentChange } from '../domain/projectSent.ts';
import type { Rights } from '../domain/rights.ts';
import type { EditIfNeeded } from '../domain/teamPlace.ts';
import { settingsSaved } from '../domain/workspaceChange.ts';
import { afterKept } from './afterSave.ts';
import type { CopyDeps, Parts, Watcher } from './copyParts.ts';
import type { EntryDoor } from './entry.ts';
import { HeldDemo } from './heldDemo.ts';
import { HeldWorkspace } from './heldWorkspace.ts';
import type { AskedName, WorkspaceChanging, WorkspaceEntry } from './workspacePorts.ts';
import { Serial } from '@vikha/domain';

/** The copy's workspace, its parts, and what changes it. */
export class CopyWorkspace implements EntryDoor {
  readonly #deps: CopyDeps;
  readonly #held: HeldWorkspace;
  readonly #line: Serial;
  readonly #demo: HeldDemo;

  /** Over these dependencies and what is held in this line, its plan catching a demo up before each read. */
  private constructor(deps: CopyDeps, held: HeldWorkspace, line: Serial) {
    this.#deps = deps;
    this.#held = held;
    this.#line = line;
    this.#demo = new HeldDemo({ held, line, demo: deps.demo, team: new TeamAccess(this, deps.members) });
    held.openWith(() => this.caughtUp());
  }

  /** The copy holding this workspace (none: null) as its store has it, its parts made. */
  static async open(deps: CopyDeps, workspace: Workspace | null): Promise<CopyWorkspace> {
    const line = new Serial();
    return new CopyWorkspace(deps, await HeldWorkspace.open(deps, line, workspace?.id ?? null), line);
  }

  /** A demo read on a later day than it was caught up to gets the studio's days between; anything else stays as it is. */
  caughtUp(): Promise<void> {
    return this.#demo.caughtUp();
  }

  /** The parts of the workspace held now. */
  parts(): Parts {
    return this.#held.parts();
  }

  /** Hear the parts each time they are made again, from now on. */
  watch(watcher: Watcher): void {
    this.#held.watch(watcher);
  }

  /** The workspace held now; null when the copy holds none. */
  held(): Workspace | null {
    return this.#held.workspace();
  }

  /**
   * Resolves once the workspace is held as its store had it less than five seconds ago, for a request to be judged and
   * answered by: one another server deleted meanwhile is held no more.
   *
   * @throws what the store fails with: the request is refused, never answered by a workspace that may have changed.
   */
  heldAsKept(): Promise<void> {
    return this.#held.asKept();
  }

  /** A question about the workspace held asked with others', from now: what takes its answer (`heldWorkspace.ts`). */
  asking(): (keeping: string | null) => void {
    return this.#held.asking();
  }

  /** What the workspace held now is called and whose it is, as its store has it at this moment; null when there is none. */
  async stored(): Promise<OwnedWorkspace | null> {
    const held = this.held();
    return held === null ? null : this.#deps.store.owned(held.id);
  }

  /** The workspace held, with the name another process, the command, gave back to its owner taken from the store. */
  async nameRead(): Promise<Workspace | null> {
    const held = this.held();
    const stored = await this.stored();
    if (held !== null) this.#held.reread(held, nameAsStored(held, stored));
    return this.held();
  }

  /** Resolves once a change being kept now, if any, is held with its parts made again. */
  settled(): Promise<void> {
    return this.#line.run(() => Promise.resolve());
  }

  /** Whether the copy holds no workspace. */
  isEmpty(): boolean {
    return this.held() === null;
  }

  /** The team people are admitted by: nobody in an empty copy. */
  team(): Promise<Team> {
    return this.parts().team.read();
  }

  /** The person's role in the workspace. */
  roleOf(email: string): WorkspaceRole {
    const held = this.held();
    return held === null ? 'member' : roleIn(held.settings, email);
  }

  /** A member came in: the first where there is no owner becomes it, unless another server named one: it is read. */
  enter(email: string): Promise<void> {
    return this.#line.run(async () => {
      const workspace = this.held();
      if (workspace === null || workspace.settings.owner !== undefined) return;
      await this.#deps.store.keepOwner(workspace.id, email);
      await this.#held.hold(workspace.id);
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
      const made = this.parts().clock.today();
      const draft = demoDraft(demo.team(made), newcomer, { name: asked.name, made, seat: demo.seat });
      return { draft, hold: (kept) => this.#demo.fill(kept.id, { made, owner: newcomer.email }) };
    });
  }

  /** An empty copy's first workspace kept as this draft at this address, and held; false when the copy holds one. */
  start(draft: WorkspaceDraft, address: string | null): Promise<boolean> {
    return this.#made(address, () => ({ draft, hold: (kept) => this.#held.hold(kept.id) }));
  }

  /** What is made, told at its turn, kept where no workspace is held, then held, undone when that fails; false when one is. */
  #made(address: string | null, asMade: () => Made): Promise<boolean> {
    return this.#line.run(async () => {
      if (this.held() !== null) return false;
      const { store, isBeside } = this.#deps;
      const { draft, hold } = asMade();
      const kept = await (isBeside === true ? store.keepBeside(draft, address) : store.keepFirst(draft, address));
      await (kept === null
        ? this.#held.hold((await store.first())?.id ?? null)
        : undoneIfFailed(hold(kept), () => this.#undone(kept.id)));
      return kept !== null;
    });
  }

  /** Wipe the workspace with all it holds and hold none in its place; an answer lost when only the second failed. */
  async #undone(id: string): Promise<void> {
    await this.#deps.store.wipe(id);
    await this.#deps.files.dropTasks(id);
    await afterKept(() => this.#held.hold(null));
  }

  /**
   * Delete the workspace for good when its owner asks and names it, no other: whether it was the last, asked first.
   *
   * @throws NotOwnerError when someone else asks; RefusedError when the name is another or there is no workspace.
   */
  remove(asked: { readonly by: Deleter; readonly name: string }): Promise<boolean> {
    return this.#line.run(async () => {
      const workspace = await this.stored();
      if (workspace === null) throw new RefusedError('This copy holds no workspace');
      deletable(workspace, asked);
      const isLast = await this.#deps.store.isOnly(workspace.id);
      await this.#undone(workspace.id);
      this.#deps.say(`Workspace ${workspace.id} deleted by its owner`);
      return isLast;
    });
  }

  /**
   * Run what writes of the workspace held through another store, then hold it as kept, its parts made again.
   *
   * @throws what the write throws; LostAnswerError when it was kept and could not be held again.
   */
  keptBeside<T>(write: () => Promise<T>): Promise<T> {
    return this.#line.run(async () => {
      const kept = await write();
      await afterKept(() => this.#held.hold(this.held()?.id ?? null));
      return kept;
    });
  }

  /** Keep the settings as a save from their window by this person, with these rights, sets them, as {@link edit} and {@link settingsSaved} do. */
  change(change: SentChange, entry: WorkspaceEntry, rights: Rights): Promise<Workspace> {
    return this.edit(settingsSaved(change, entry.by, rights), entry);
  }

  /**
   * Keep what the edit makes of the workspace as its store has it, logged, and hold it, its parts made again; nothing
   * when it makes null.
   *
   * @throws RefusedError when there is no workspace; AddressTakenError when another has the address; what the edit throws.
   */
  edit(edit: EditIfNeeded, entry: WorkspaceEntry): Promise<Workspace> {
    return this.#changed((kept) => {
      const next = edit(kept, this.parts().fixed);
      return next && { workspace: next, entry };
    });
  }

  /** Delete the example the workspace started from, for good, as {@link exampleCleared} lets: the workspace after it. */
  clearExample(by: string): Promise<Workspace> {
    return this.#changed((kept) => {
      const { clock, fixed } = this.parts();
      const leaving = { by, today: clock.today(), caughtUpTo: kept.settings.caughtUpTo };
      return { workspace: exampleCleared(by)(kept, fixed), entry: exampleLeaving(this.#deps.demo, leaving) };
    });
  }

  /** The change of the workspace held kept and held, in its turn. */
  #changed(changing: WorkspaceChanging): Promise<Workspace> {
    return this.#line.run(async () => {
      const held = this.held();
      if (held === null) throw new RefusedError('This copy holds no workspace');
      return this.#held.change(held.id, changing);
    });
  }
}
