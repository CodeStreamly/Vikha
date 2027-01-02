// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace a running server holds, with its parts, kept as its store has it: what another server keeps is taken up
 * once it is told, and a request never goes by a word on it older than five seconds.
 *
 * @remarks
 * Several servers may hold one workspace at once, and each may be stopped for a while between two requests: what was
 * told meanwhile is lost, and it cannot know. So being told of a change only makes what is held unsure
 * (`sureWord.ts`); what makes it sure is a read of the store, or a save of this server's own, which reads it first.
 *
 * What changes the workspace held runs in the line of steps it is given (`workspace.ts`), one at a time.
 *
 * @security the workspace a request is judged in - whoever lost their way in on another server has none here either
 */
import type { Workspace } from '../domain/workspace.ts';
import { afterKept } from './afterSave.ts';
import type { HoldingDeps, Parts, Watcher } from './copyParts.ts';
import { SureWord, type Asked } from './sureWord.ts';
import type { KeptWorkspace, WorkspaceChanging } from './workspacePorts.ts';
import { SharedStep, type Serial } from '@vikha/domain';

/** The workspace held now, if any, and its parts. */
export class HeldWorkspace {
  readonly #deps: HoldingDeps;
  readonly #word: SureWord;
  readonly #watchers: Watcher[] = [];
  readonly #heard: SharedStep<void>;
  readonly #asked: SharedStep<void>;
  #kept: KeptWorkspace | null;
  #parts: Parts;
  /** The workspace whose changes are heard, and how to stop hearing them. */
  #hearing: { readonly id: string; readonly leave: () => void } | null = null;
  #opening: (() => Promise<void>) | null = null;

  /** Holding this workspace and its parts, its changes taken up in this line. */
  private constructor(deps: HoldingDeps, line: Serial, [kept, parts]: readonly [KeptWorkspace | null, Parts]) {
    this.#deps = deps;
    this.#word = new SureWord(deps.moment);
    [this.#kept, this.#parts] = [kept, parts];
    this.#heard = new SharedStep(line, () => this.#takenUp());
    this.#asked = new SharedStep(line, () => this.#compared());
  }

  /**
   * The workspace with this id (null, or no such one: none) held with its parts, its changes heard from now on.
   *
   * @remarks
   * Asked about once more as soon as it is heard of, so nothing kept since it was read is missed.
   */
  static async open(deps: HoldingDeps, line: Serial, id: string | null): Promise<HeldWorkspace> {
    const kept = id === null ? null : await deps.store.asKept(id);
    const held = new HeldWorkspace(deps, line, [kept, await deps.partsOf(kept?.workspace ?? null)]);
    held.#hear(kept?.workspace.id ?? null);
    await held.asKept();
    return held;
  }

  /** The workspace held; null when none is. */
  workspace(): Workspace | null {
    return this.#kept?.workspace ?? null;
  }

  /** Its parts, as last made. */
  parts(): Parts {
    return this.#parts;
  }

  /** Hear the parts each time they are made again, from now on. */
  watch(watcher: Watcher): void {
    this.#watchers.push(watcher);
  }

  /** Run this before each read of the plan, of the parts as they are and of all made later. */
  openWith(opening: () => Promise<void>): void {
    this.#opening = opening;
    this.#parts.plans.openWith(opening);
  }

  /**
   * Hold the workspace with this id as its store has it now (null, or no such one: none), its parts made again.
   *
   * @remarks
   * Its changes are heard from before it is read, so none is missed between the two. What is held is no sure word from
   * then on: when it cannot be read, the next request asks.
   */
  async hold(id: string | null): Promise<void> {
    this.#hear(id);
    this.#word.doubt();
    const asked = this.#word.asking();
    await this.#become(id === null ? null : await this.#deps.store.asKept(id), asked);
  }

  /** This workspace, if it is held still, with one of its settings as it was just read; the rest is still what was last kept. */
  reread(held: Workspace, workspace: Workspace): void {
    if (this.#kept?.workspace === held) this.#kept = { ...this.#kept, workspace };
  }

  /**
   * Keep what the change makes of the workspace with this id as its store has it, and hold that, its parts made again
   * unless it is the very keeping held.
   *
   * @throws what the store throws, nothing kept; LostAnswerError when it was kept and could not be held again: what is
   *   held is unsure from then on, so the next request reads it.
   */
  async change(id: string, changing: WorkspaceChanging): Promise<Workspace> {
    const asked = this.#word.asking();
    const after = await this.#deps.store.change(id, changing);
    if (after.keeping === this.#kept?.keeping) this.#word.give(asked);
    else await afterKept(() => this.#become(after, asked));
    return after.workspace;
  }

  /** The same for a change the parts go on with: they are made again only when another server's came before it. */
  async changeWithin(id: string, changing: WorkspaceChanging): Promise<void> {
    const asked = this.#word.asking();
    const after = await this.#deps.store.change(id, changing);
    if (after.over !== this.#kept?.keeping) {
      await this.#become(after, asked);
      return;
    }
    this.#kept = after;
    this.#word.give(asked);
  }

  /**
   * Resolves once the workspace is held as its store had it less than five seconds ago: asked about when the last sure
   * word is older, once for all who ask together; nothing is asked while none is held.
   *
   * @throws what the store fails with: the workspace held may be another by now.
   */
  async asKept(): Promise<void> {
    if (this.#kept !== null && !this.#word.isGood()) await this.#asked.ask();
  }

  /**
   * A question about the workspace held asked from now together with others': what takes its answer, the keeping read.
   *
   * @remarks
   * Only the very keeping held is a sure word; after any other answer it is asked about on its own (`asKept`).
   */
  asking(): (keeping: string | null) => void {
    const asked = this.#word.asking();
    return (keeping) => {
      if (keeping === this.#kept?.keeping) this.#word.give(asked);
    };
  }

  /** Hold what the store has where it differs from the workspace held; a word given meanwhile spares the question. */
  async #compared(): Promise<void> {
    if (this.#kept === null || this.#word.isGood()) return;
    const { workspace, keeping: held } = this.#kept;
    const asked = this.#word.asking();
    const keeping = await this.#deps.store.keepingOf(workspace.id);
    if (keeping === held) {
      this.#word.give(asked);
      return;
    }
    if (keeping === null) await this.#deps.files.dropTasks(workspace.id);
    await this.hold(workspace.id);
  }

  /** A change heard of taken up; when it cannot be, that is told, and what is held stays unsure. */
  async #takenUp(): Promise<void> {
    try {
      await this.#compared();
    } catch (error: unknown) {
      this.#deps.reporter.report(error, { action: "take up another server's change of the workspace" });
    }
  }

  /** Hold what was asked for, its parts made again and every watcher told; nothing is sure until they are made. */
  async #become(kept: KeptWorkspace | null, asked: Asked): Promise<void> {
    this.#word.doubt();
    const parts = await this.#deps.partsOf(kept?.workspace ?? null);
    if (this.#opening !== null) parts.plans.openWith(this.#opening);
    [this.#kept, this.#parts] = [kept, parts];
    this.#word.give(asked);
    this.#hear(kept?.workspace.id ?? null);
    for (const watcher of this.#watchers) await watcher(parts);
  }

  /** Hear the changes of the workspace with this id, and of no other. */
  #hear(id: string | null): void {
    if (id === (this.#hearing?.id ?? null)) return;
    this.#hearing?.leave();
    const heard = (): void => {
      this.#word.takeBack();
      this.#parts.plans.doubt();
      void this.#heard.ask();
    };
    this.#hearing = id === null ? null : { id, leave: this.#deps.feed.hear(id, heard) };
  }
}
