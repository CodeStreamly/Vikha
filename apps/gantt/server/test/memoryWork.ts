// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The store of a workspace's statuses, types and priorities in memory, with the lines of their history and what the
 * example added.
 */
import { canonical } from '@vikha/domain';
import type { HistoryLine } from '../src/application/agentKeyPorts.ts';
import type { PriorityChanging, WorkChanging, WorkReason, WorkStore } from '../src/application/ports.ts';
import { USUAL_KEPT, type KeptWork } from '../src/domain/keptWork.ts';
import { firstsBefore, rankedAnew } from '../src/domain/movedPriorities.ts';
import { movedTasks } from '../src/domain/movedTasks.ts';
import type { OwnTask, TasksWritten } from '../src/domain/ownTasks.ts';

/** The tasks that stand in the lists, as a change of the priorities reads and writes them. */
interface RankedTasks {
  readonly tasks: () => readonly OwnTask[];
  /** The ids of the projects kept in Vikha. */
  readonly projects: () => ReadonlySet<string>;
  readonly write: (written: Omit<TasksWritten, 'about'>) => void;
}

/** The lists kept in memory, those a workspace starts with unless given, and each line of their history. */
export class MemoryWork implements WorkStore {
  lists: KeptWork;
  readonly lines: HistoryLine[] = [];
  /** The person of the plan each change kept would move the tasks as; null for one the plan does not name. */
  readonly movers: (string | null)[] = [];
  /** The ids of what the example added and nobody changed since. */
  readonly example = new Set<string>();

  /** The tasks the priorities are of; none until a store of tasks stands beside this one. */
  ranked: RankedTasks = { tasks: () => [], projects: () => new Set(), write: () => undefined };
  /** Each project a change gave another priority for its new tasks, with the one they got before. */
  readonly formers: (readonly [project: string, priority: string])[] = [];

  /** The store holding these lists, the usual ones where one is not given. */
  constructor(lists: Partial<KeptWork> = {}) {
    this.lists = { ...USUAL_KEPT, ...lists };
  }

  /** The lists held now. */
  read(): Promise<KeptWork> {
    return Promise.resolve(this.lists);
  }

  /** Keep what the change makes of the lists, an entry it adds under `new-1`, `new-2`..., and of the tasks it moves. */
  async change(change: WorkChanging, { isExample = false, by, comment, moving }: WorkReason): Promise<KeptWork> {
    const id = `new-${String(this.lines.length + 1)}`;
    const { work, summary, about, ...answers } = await Promise.resolve(change(this.lists, id));
    if (summary === null) return this.lists;
    const lists = { to: null, ...answers, before: this.lists, after: { ...this.lists, ...work } };
    this.ranked.write(movedTasks(this.ranked.tasks(), lists, { ...moving, comment }));
    this.lists = lists.after;
    this.lines.push({ by, comment, summary });
    this.movers.push(moving.by);
    this.example.delete(about);
    if (isExample) this.example.add(about);
    return this.lists;
  }

  /** Keep what the change makes of the priorities, one it adds under `new-1`, `new-2`..., and of the tasks it moves. */
  async rank(change: PriorityChanging, { isExample = false, by, comment, moving }: WorkReason): Promise<KeptWork> {
    const [before, tasks] = [this.lists, this.ranked.tasks()];
    const held = { work: before, tasks, projects: this.ranked.projects() };
    const { work, gets, summary } = await Promise.resolve(change(held, `new-${String(this.lines.length + 1)}`));
    if (summary === null) return before;
    this.lists = work;
    this.ranked.write(rankedAnew(tasks, { before, after: work, gets }, { ...moving, comment }));
    this.formers.push(...firstsBefore(tasks, before, work));
    this.lines.push({ by, comment, summary });
    this.movers.push(moving.by);
    const same = new Set(before.priorities.map((one) => canonical(one)));
    for (const { id } of work.priorities.filter((one) => !same.has(canonical(one)))) {
      this.example.delete(id);
      if (isExample) this.example.add(id);
    }
    return work;
  }
}
