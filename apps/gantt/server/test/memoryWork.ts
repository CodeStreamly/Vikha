// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The store of a workspace's statuses and types in memory, with the lines of their history and what the example added. */
import { USUAL_WORK, type WorkLists } from '@vikha/domain';
import type { HistoryLine } from '../src/application/agentKeyPorts.ts';
import type { WorkChanging, WorkReason, WorkStore } from '../src/application/ports.ts';

/** The statuses and types kept in memory, those a workspace starts with unless given, and each line of their history. */
export class MemoryWork implements WorkStore {
  lists: WorkLists;
  readonly lines: HistoryLine[] = [];
  /** The person of the plan each change kept would move the tasks as; null for one the plan does not name. */
  readonly movers: (string | null)[] = [];
  /** The ids of what the example added and nobody changed since. */
  readonly example = new Set<string>();

  /** The store holding these lists. */
  constructor(lists: WorkLists = USUAL_WORK) {
    this.lists = lists;
  }

  /** The lists held now. */
  read(): Promise<WorkLists> {
    return Promise.resolve(this.lists);
  }

  /** Keep what the change makes of the lists, an entry it adds under `new-1`, `new-2`..., with its line; else nothing. */
  async change(change: WorkChanging, { isExample = false, by, comment, moving }: WorkReason): Promise<WorkLists> {
    const id = `new-${String(this.lines.length + 1)}`;
    const { work, summary, about } = await Promise.resolve(change(this.lists, id));
    if (summary === null) return this.lists;
    this.lists = work;
    this.lines.push({ by, comment, summary });
    this.movers.push(moving.by);
    this.example.delete(about);
    if (isExample) this.example.add(about);
    return work;
  }
}
