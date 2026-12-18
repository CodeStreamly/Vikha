// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The folders a workspace keeps outside the database: the invented seed a demo is filled from (`apps/gantt/seed/`,
 * built into the image), and the workspace's task copy (`CACHE_DIR`/jira).
 *
 * @remarks
 * The seed is read only: its team (`team/config.toml`), its payments (`finance/payments.json`) and its task copy
 * (`jira/`, laid out as a pull leaves the cache), each validated as the copy's own files are.
 */
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { WorkspaceFiles } from '../application/ports.ts';
import type { RawPaymentsDoc } from '../domain/raw.ts';
import type { TeamToml } from '../domain/team.ts';
import { TomlTeamFile } from './files.ts';
import { parsed, PAYMENTS } from './parse.ts';

/** The seed folder, and the folder of the workspace's task copy. */
export class WorkspaceFolders implements WorkspaceFiles {
  readonly #seed: string;
  readonly #tasks: string;

  /** The seed in this folder; the task copy in that one. */
  constructor(seed: string, tasks: string) {
    this.#seed = seed;
    this.#tasks = tasks;
  }

  /** The seed's team, validated. */
  seedTeam(): Promise<TeamToml> {
    return Promise.resolve(new TomlTeamFile(join(this.#seed, 'team', 'config.toml')).document());
  }

  /** The seed's payments file, validated. */
  seedPayments(): Promise<RawPaymentsDoc> {
    return Promise.resolve(parsed(PAYMENTS, readFileSync(join(this.#seed, 'finance', 'payments.json'), 'utf8')));
  }

  /** The seed's task copy in place of the workspace's; a hidden file or folder a tool left in the seed stays behind. */
  async seedTasks(): Promise<void> {
    await this.dropTasks();
    cpSync(join(this.#seed, 'jira'), this.#tasks, {
      recursive: true,
      filter: (from) => !basename(from).startsWith('.'),
    });
  }

  /** The workspace's task copy removed. */
  dropTasks(): Promise<void> {
    rmSync(this.#tasks, { recursive: true, force: true });
    return Promise.resolve();
  }
}
