// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha in memory with the links between them, over the same lists and projects as the workspace's
 * other stores in memory.
 */
import assert from 'node:assert/strict';
import type { ItemComment } from '@vikha/domain';
import { OwnTasksService } from '../src/application/ownTasks.ts';
import type { PlanService } from '../src/application/refresh.ts';
import type { Clock, CommentKept, CommentSaid, OwnTasksStore, TaskMaking } from '../src/application/ports.ts';
import { threadOf } from '../src/domain/commentThreads.ts';
import {
  goneElsewhere,
  type KeptLine,
  type OwnTask,
  type OwnTasks,
  type TasksHeld,
  type TasksWritten,
} from '../src/domain/ownTasks.ts';
import { projectKey, startsHeld, type StartHeld, type TaskKeys } from '../src/domain/projectKeys.ts';
import {
  counterFor,
  counterOf,
  keyNext,
  keysNext,
  renumbered,
  type KeysBeside,
  type StartCounter,
} from '../src/domain/taskNumbers.ts';
import type { KnownProject } from '../src/domain/projects.ts';
import { MemoryLinks } from './memoryLinks.ts';
import { MemoryWork } from './memoryWork.ts';
import { atAcme, MemoryProjects, type NumberedTasks } from './projects.ts';

/** Everything of one task, as memory keeps it. */
interface Kept {
  readonly task: OwnTask;
  readonly history: readonly KeptLine[];
  readonly comments: readonly ItemComment[];
  readonly changedAt: string;
}

/** The tasks kept in memory, by their keys, with how far each start's numbers went. */
export class MemoryTasks implements OwnTasksStore, NumberedTasks {
  readonly kept = new Map<string, Kept>();
  readonly links = new MemoryLinks();
  #counters: readonly StartCounter[] = [];
  readonly #asked = new Map<string, string>();
  readonly #work: MemoryWork;
  readonly #projects: Pick<MemoryProjects, 'known'>;

  /** The store beside these lists and projects. */
  constructor(work = new MemoryWork(), projects: Pick<MemoryProjects, 'known'> = new MemoryProjects()) {
    this.#work = work;
    this.#projects = projects;
    if (projects instanceof MemoryProjects) projects.tasks = this;
    work.ranked = {
      tasks: () => this.#tasks(),
      projects: () => new Set(this.#projects.known.filter(({ own }) => own !== undefined).map(({ id }) => id)),
      write: (written) => {
        this.#keep(written);
      },
    };
  }

  /** Every task told whole, in the order they were made. */
  all(): Promise<OwnTasks> {
    const tasks = [...this.kept.values()].map(({ task, ...told }) => ({ ...task, ...told }));
    return Promise.resolve({ tasks, links: this.links.held().links, work: this.#work.lists });
  }

  /** Keep the task made under the next key, once for one id. */
  async make({ keys: beside, project, make, asked }: TaskMaking): Promise<string> {
    await Promise.resolve();
    const before = asked === null ? undefined : this.#asked.get(asked);
    if (before !== undefined) return before;
    const held = this.#held();
    const { key, counter } = keyNext(counterFor({ counters: this.#counters, held }, project(held), beside));
    const written = make(held, key, this.links.fresh);
    this.#count(counter);
    if (asked !== null) this.#asked.set(asked, written.about);
    this.#keep(written);
    return written.about;
  }

  /** Keep what the change makes, the tasks sent to a project with a key called by its next ones. */
  async change(change: Parameters<OwnTasksStore['change']>[0], beside: KeysBeside): Promise<string> {
    await Promise.resolve();
    const held = this.#held();
    const written = change(held, this.links.fresh);
    this.#keep(written);
    const gone = goneElsewhere(held, written);
    const from = counterFor({ counters: this.#counters, held }, gone[0]?.draft.project ?? null, beside);
    if (gone.length === 0 || from.isShared) return written.about;
    const { called, counter } = keysNext(from, gone);
    this.#count(counter);
    return this.#callBy(called)(written.about);
  }

  /** What the keys of the tasks start with, those they had too. */
  starts(): StartHeld[] {
    return startsHeld(this.#numbered());
  }

  /** Number the project's tasks by the key it has now, as the database does in the save of the project. */
  number(project: KnownProject): void {
    const key = projectKey(project);
    if (key === null) return;
    const own = this.#numbered().filter((task) => task.project === project.id);
    const { called, counter } = renumbered(own, counterOf(this.#counters, key, false));
    this.#count(counter);
    this.#callBy(called);
  }

  /** Every task in the order they were made. */
  #tasks(): OwnTask[] {
    return [...this.kept.values()].map(({ task }) => task);
  }

  /** Every task by its keys, with its project. */
  #numbered(): Required<TaskKeys>[] {
    return [...this.kept.values()].map(({ task }) => ({ ...task, project: task.draft.project }));
  }

  /** Keep this counter in place of the one of its start. */
  #count(counter: StartCounter): void {
    this.#counters = [...this.#counters.filter(({ prefix }) => prefix !== counter.prefix), counter];
  }

  /** Call each of these tasks by its key, wherever a task names one; what a key it had answers is the one it has now. */
  #callBy(anew: readonly (readonly [Pick<TaskKeys, 'key'>, string])[]): (key: string) => string {
    const now = new Map(anew.map(([{ key }, called]) => [key, called]));
    const called = (key: string): string => now.get(key) ?? key;
    const all = [...this.kept.values()].map(({ task, ...told }) => {
      const { key: had, formerKeys, draft } = task;
      const key = called(had);
      const ever = [...new Set([...formerKeys, had, key])];
      const former = ever.filter((one, place) => one !== key || place < ever.length - 1);
      const parent = draft.parent === null ? null : called(draft.parent);
      return [key, { ...told, task: { ...task, key, formerKeys: former, draft: { ...draft, parent } } }] as const;
    });
    this.links.rename(called);
    this.kept.clear();
    for (const [key, kept] of all) this.kept.set(key, kept);
    return called;
  }

  /** Keep the comment, under `said-1`, `said-2`... of its task. */
  async say({ find, text, by, at, to, agent }: CommentSaid): Promise<CommentKept> {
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
    return Promise.resolve({ key, id: comment.id, to: thread });
  }

  /** What a change is made to, as it is at this moment whatever is kept after it. */
  #held(): TasksHeld {
    const own = this.#projects.known.filter((project) => project.own !== undefined);
    const kept = new Map(this.kept);
    const projects = new Map(own.map((one) => [one.id, projectKey(one)]));
    const there = { tasks: this.#tasks(), ...this.links.held(), work: this.#work.lists };
    return { ...there, projects, historyOf: (key) => kept.get(key)?.history ?? [] };
  }

  /** The tasks written over those kept, each with its new lines, one that only got a line too; and the links. */
  #keep({ tasks, lines: told, links }: Omit<TasksWritten, 'about'>): void {
    if (links !== undefined) this.links.write(links);
    const whole = new Map(tasks.map((task) => [task.key, task]));
    for (const called of new Set([...whole.keys(), ...told.map(({ key }) => key)])) {
      const was = this.kept.get(called);
      const task = whole.get(called) ?? was?.task ?? assert.fail(`no task ${called}`);
      const lines = told.filter(({ key }) => key === called).map(({ change }) => change);
      const history = [...(was?.history ?? []), ...lines];
      const changedAt = lines.at(-1)?.at ?? was?.changedAt ?? task.made.at;
      this.kept.set(task.key, { task, history, comments: was?.comments ?? [], changedAt });
    }
  }
}

/** The use cases of these tasks over this plan, their keys starting with ACME where their project has none. */
export function tasksOver(
  store: MemoryTasks,
  over: { readonly plans: PlanService; readonly clock: Clock },
): OwnTasksService {
  return new OwnTasksService({ ...over, store, keys: atAcme });
}
