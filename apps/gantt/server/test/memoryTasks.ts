// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha in memory, over the same lists and projects as the workspace's other stores in memory. */
import assert from 'node:assert/strict';
import type { ItemComment, TaskChange } from '@vikha/domain';
import { OwnTasksService } from '../src/application/ownTasks.ts';
import type { PlanService } from '../src/application/refresh.ts';
import type { Clock, CommentSaid, OwnTasksStore, TaskMaking } from '../src/application/ports.ts';
import { threadOf } from '../src/domain/commentThreads.ts';
import type { OwnTask, OwnTasks, TasksHeld, TasksWritten } from '../src/domain/ownTasks.ts';
import { MemoryWork } from './memoryWork.ts';
import { MemoryProjects } from './projects.ts';

/** Everything of one task, as memory keeps it. */
interface Kept {
  readonly task: OwnTask;
  readonly history: readonly TaskChange[];
  readonly comments: readonly ItemComment[];
  readonly changedAt: string;
}

/** The tasks kept in memory, by their keys, with what the next one is called. */
export class MemoryTasks implements OwnTasksStore {
  readonly kept = new Map<string, Kept>();
  prefix: string | null = null;
  next = 1;
  readonly #asked = new Map<string, string>();
  readonly #work: MemoryWork;
  readonly #projects: Pick<MemoryProjects, 'known'>;

  /** The store beside these lists and projects. */
  constructor(work = new MemoryWork(), projects: Pick<MemoryProjects, 'known'> = new MemoryProjects()) {
    this.#work = work;
    this.#projects = projects;
  }

  /** Every task told whole, in the order they were made. */
  all(): Promise<OwnTasks> {
    const tasks = [...this.kept.values()].map(({ task, ...told }) => ({ ...task, ...told }));
    return Promise.resolve({ tasks, work: this.#work.lists });
  }

  /** Keep the task made under the next key, once for one id. */
  async make({ prefix, make, asked }: TaskMaking): Promise<string> {
    const before = asked === null ? undefined : this.#asked.get(asked);
    if (before !== undefined) return before;
    const start = this.prefix ?? (await prefix());
    const written = make(this.#held(), `${start}-${String(this.next)}`);
    this.prefix = start;
    this.next += 1;
    if (asked !== null) this.#asked.set(asked, written.about);
    return this.#keep(written).about;
  }

  /** Keep what the change makes. */
  async change(change: (held: TasksHeld) => TasksWritten): Promise<TasksWritten> {
    return this.#keep(await Promise.resolve(change(this.#held())));
  }

  /** Keep the comment, under `said-1`, `said-2`... of its task. */
  async say({ find, text, by, at, to, agent }: CommentSaid): Promise<string> {
    const { key } = find(this.#held());
    const kept = this.kept.get(key) ?? assert.fail(`no task ${key}`);
    const thread = threadOf(kept.comments, to);
    const comment = {
      id: `said-${String(kept.comments.length + 1)}`,
      ...{ text, by, at },
      ...(agent === undefined ? {} : { agent }),
    };
    const answered = thread === null ? comment : { ...comment, to: thread };
    this.kept.set(key, { ...kept, comments: [...kept.comments, answered], changedAt: at });
    return Promise.resolve(key);
  }

  /** What a change is made to. */
  #held(): TasksHeld {
    const own = this.#projects.known.filter((project) => project.own !== undefined).map(({ id }) => id);
    const tasks = [...this.kept.values()].map(({ task }) => task);
    return { tasks, work: this.#work.lists, projects: new Set(own) };
  }

  /** The tasks written over those kept, each with its new lines. */
  #keep(written: TasksWritten): TasksWritten {
    for (const task of written.tasks) {
      const was = this.kept.get(task.key);
      const lines = written.lines.filter(({ key }) => key === task.key).map(({ change }) => change);
      const history = [...(was?.history ?? []), ...lines];
      const changedAt = lines.at(-1)?.at ?? was?.changedAt ?? task.made.at;
      this.kept.set(task.key, { task, history, comments: was?.comments ?? [], changedAt });
    }
    return written;
  }
}

/** The use cases of these tasks over this plan, their keys starting with ACME. */
export function tasksOver(
  store: MemoryTasks,
  over: { readonly plans: PlanService; readonly clock: Clock },
): OwnTasksService {
  return new OwnTasksService({ ...over, store, prefix: () => Promise.resolve('ACME') });
}
