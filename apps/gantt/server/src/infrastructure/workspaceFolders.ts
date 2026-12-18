// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The folder a workspace keeps outside the database: its task copy (`CACHE_DIR`/jira). */
import { rmSync } from 'node:fs';
import type { WorkspaceFiles } from '../application/ports.ts';

/** The folder of the workspace's task copy. */
export class WorkspaceFolders implements WorkspaceFiles {
  readonly #tasks: string;

  /** The task copy in this folder. */
  constructor(tasks: string) {
    this.#tasks = tasks;
  }

  /** The workspace's task copy removed. */
  dropTasks(): Promise<void> {
    rmSync(this.#tasks, { recursive: true, force: true });
    return Promise.resolve();
  }
}
