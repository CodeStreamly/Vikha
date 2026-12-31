// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The folders the workspaces keep outside the database: each one's task copy, `CACHE_DIR/jira/<workspace id>`.
 *
 * @remarks
 * A copy from before workspaces had folders of their own kept its one task copy at `CACHE_DIR`/jira itself; it is
 * moved into its workspace's folder on the first start after the upgrade ({@link WorkspaceFolders.moveOldTasks}), so
 * no pull is lost and no other workspace reads it.
 */
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Moment, WorkspaceFiles } from '../application/ports.ts';
import { isMissing } from './files.ts';
import { FolderLine } from './folderLine.ts';
import { SystemMoment } from './secrets.ts';

/** What a task copy at the root holds, from before several projects: its items and its last pull's state (`atlassian/cache.ts`). */
const TASK_FILES = ['items', 'state.json'] as const;

/** The folder of a workspace that is none: an empty copy reads its tasks from nowhere a workspace's are. */
const NONE = 'none';

/** The folder of every workspace's task copy, one folder per workspace id. */
export class WorkspaceFolders implements WorkspaceFiles {
  readonly #root: string;
  readonly #moment: Moment;
  readonly #lines = new Map<string, FolderLine>();

  /** The task copies under this folder, how sure what stands in each is told by this clock. */
  constructor(root: string, moment: Moment = new SystemMoment()) {
    this.#root = root;
    this.#moment = moment;
  }

  /** The turns taken over the folder of the workspace with this id: the same for everyone who asks. */
  lineOf(id: string): FolderLine {
    const line = this.#lines.get(id) ?? new FolderLine(this.#moment);
    this.#lines.set(id, line);
    return line;
  }

  /** The folder of the task copy of the workspace with this id; for none, a folder no workspace has. */
  tasksOf(id: string | null): string {
    return join(this.#root, id ?? NONE);
  }

  /** The task copy of the workspace with this id removed; removing one that is not there is no error. */
  dropTasks(id: string): Promise<void> {
    this.#lines.delete(id);
    rmSync(this.tasksOf(id), { recursive: true, force: true });
    return Promise.resolve();
  }

  /**
   * The task copy kept at the root by a copy from before workspaces had folders, moved into the folder of the
   * workspace with this id, the copy's first: each of its files that is still at the root and not in that folder yet.
   *
   * @remarks
   * Runs at every start, so a move cut off half way is finished by the next; a file already gone from the root (moved
   * by an earlier start, or by another at the same time) is moved, and one the workspace already holds is never
   * overwritten.
   *
   * @throws Error when a file cannot be moved for any other reason than its being gone.
   */
  moveOldTasks(id: string): void {
    const target = this.tasksOf(id);
    mkdirSync(target, { recursive: true });
    for (const name of TASK_FILES) {
      if (!existsSync(join(target, name))) movedUnlessGone(join(this.#root, name), join(target, name));
    }
  }
}

/** The file moved to its place; nothing when it is gone already. */
function movedUnlessGone(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (error: unknown) {
    if (!isMissing(error)) throw error;
  }
}
