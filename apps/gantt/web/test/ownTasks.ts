// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project of Acme whose tasks are kept in Vikha, for the page's tests: a task of it, the plan it stands on, and the
 * server's store of the tasks in memory, held to the shared rules.
 */
import {
  canonical,
  drawnMeaning,
  EMPTY_TASK,
  hoursLeft,
  TASK_FIELDS,
  taskKept,
  type CommentAdding,
  type TaskAdding,
  type TaskChanging,
  type TaskDraft,
  type WorkLists,
} from '@vikha/domain';
import { entryCalled } from '@vikha/domain/testing';
import type { Opened } from '../src/application/loadPlan.ts';
import type { WindowTask } from '../src/application/ownTaskChange.ts';
import { TaskChangedError, type OwnTasksStore, type TaskMaking } from '../src/application/ownTasks.ts';
import type { PulledPlan } from '../src/application/ports.ts';
import { prepare } from '../src/domain/plan.ts';
import { plan } from './fixtures.ts';

/** The project made in Vikha itself. */
export const PROJECT = { id: 'shop', name: 'Shop', own: true, priority: 5, team: ['dev-1'] };

/** The day every task here was made, and the moment it is changed. */
const [MADE, NOW] = ['2026-12-01', '2026-12-03T14:05'];

/** How the chart draws a type of each level. */
const TYPES = { over: 'epic', task: 'task', sub: 'subtask' } as const;

/** The priorities the design system draws. */
const DRAWN = ['high', 'normal', 'low'] as const;

/** «Checkout» of the shop, a task of the starting type, not started; as the server sends it. */
export function makeOwnTask(over: Partial<WindowTask> = {}): WindowTask {
  return {
    ...{ key: 'AC-1', type: 'task', title: 'Checkout', project: PROJECT.id, parent: null, epic: null },
    ...{ kind: 'task', kindName: null, state: 'todo', statusName: null, status: 'To Do', cat: 'todo', column: null },
    ...{ start: null, due: null, notBefore: null, notAfter: null, assignee: null, owner: null, blockedNote: null },
    ...{ estimate: null, estimateAt: null, remaining: null, spent: null, blocks: [], ai: null, description: null },
    ...{ criteria: null, repo: null, components: null, agents: null, agentsBy: null },
    ...{ created: MADE, closed: null, history: [], comments: [], labels: null },
    priority: over.type === 'epic' || over.type === 'subtask' ? null : 'normal',
    ...over,
  };
}

/** «Checkout» asked for in the shop's form with nothing else said, any of it said otherwise, as the server is sent it. */
export const makeTaskAsked = (over: Partial<TaskAdding['task']> = {}): TaskAdding['task'] => ({
  ...{ title: 'Checkout', project: PROJECT.id, kind: 'task', state: 'todo', priority: 'normal' },
  ...over,
});

/** The shop's plan with these tasks and the workspace's lists, as the page has it open; `projects` in place of the shop alone. */
export function makeOpenedShop(
  items: readonly WindowTask[],
  work: WorkLists,
  projects: PulledPlan['projects'] = [PROJECT],
): Extract<Opened, { readonly plan: PulledPlan }> {
  const people = [{ id: 'dev-1', name: 'Dana Reyes', short: 'Dana', norm: 40 }];
  const shop = { ...plan([]), jiraBase: '', projects, people, items: [...items], work };
  return { plan: shop, strip: '', state: 'ready' };
}

/** The shop's plan as GanttApp and the design system's own functions take it. */
export function makeShop(items: readonly WindowTask[], work: WorkLists): ReturnType<typeof prepare> {
  return prepare(makeOpenedShop(items, work).plan);
}

/** What a task says in its form; the hours left as they are shown. */
function draftOf(task: WindowTask): TaskDraft {
  const said = TASK_FIELDS.reduce<TaskDraft>(
    (draft, field) => ({ ...draft, [field]: task[field] ?? null }),
    EMPTY_TASK,
  );
  const means = task.cat === 'todo' ? 'todo' : 'progress';
  const { estimate, spent, estimateAt = null, remaining = null } = task;
  return { ...said, remaining: hoursLeft({ estimate, spent, estimateAt, remaining, means }) };
}

/** The server's tasks in memory: a change is made over what is held now, or refused as the server refuses it. */
export class FakeOwnTasks implements OwnTasksStore {
  readonly tasks: Map<string, WindowTask>;
  /** Every request, in order. */
  readonly asked: (Omit<TaskMaking, 'id'> | TaskChanging | CommentAdding)[] = [];
  /** The id of each making, in order. */
  readonly ids: string[] = [];
  /** The key of the task each making left. */
  readonly #made = new Map<string, string>();
  readonly #work: WorkLists;

  /** The store holding these tasks of a workspace with these lists. */
  constructor(tasks: readonly WindowTask[], work: WorkLists) {
    this.tasks = new Map(tasks.map((task) => [task.key, task]));
    this.#work = work;
  }

  /** The id of the next making. */
  newId(): string {
    return `id-${String(this.ids.length + 1)}`;
  }

  /** Add a comment by Dana. */
  async comment(key: string, asked: CommentAdding): Promise<WindowTask> {
    const held = this.#heldFor(key, asked);
    const comments = [
      ...(held.comments ?? []),
      { id: `c-${String(this.asked.length)}`, at: NOW, by: 'dev-1', ...asked },
    ];
    return this.put({ ...held, comments });
  }

  /** Make a task under the next key; one made by this id already is the answer. */
  async add({ id, ...asked }: TaskMaking): Promise<WindowTask> {
    const already = this.#made.get(id);
    this.ids.push(id);
    this.asked.push(asked);
    if (already !== undefined) return this.#held(already);
    const made = makeOwnTask({ key: `AC-${String(41 + this.tasks.size)}` });
    this.#made.set(id, made.key);
    return this.#keep(made, { ...EMPTY_TASK, ...asked.task }, asked.comment);
  }

  /** Change a task while each field is what the page read. */
  async change(key: string, asked: TaskChanging): Promise<WindowTask> {
    const held = this.#heldFor(key, asked);
    const draft = draftOf(held);
    if (canonical({ ...draft, ...asked.was }) !== canonical(draft))
      throw new TaskChangedError('This task changed', held);
    return this.#keep(held, { ...draft, ...asked.task }, asked.comment);
  }

  /** Change these fields as a colleague does, each with its line of the history. */
  colleague(key: string, over: Partial<Pick<WindowTask, 'title' | 'due' | 'assignee'>>): WindowTask {
    const held = this.#held(key);
    const { title = held.title, due = held.due, assignee = held.assignee } = over;
    const said = { by: 'dev-2', at: '2026-12-03T14:01', comment: null };
    const lines = [
      ...(title === held.title ? [] : [{ ...said, field: 'title' as const, from: held.title, to: title }]),
      ...(due === held.due ? [] : [{ ...said, field: 'due' as const, from: held.due, to: due }]),
      ...(assignee === held.assignee
        ? []
        : [{ ...said, field: 'assignee' as const, from: held.assignee, to: assignee }]),
    ];
    return this.put({ ...held, ...over, history: [...held.history, ...lines] });
  }

  /** Hold this task as it is. */
  put(task: WindowTask): WindowTask {
    this.tasks.set(task.key, task);
    return task;
  }

  /** The task a request names, the request noted. */
  #heldFor(key: string, asked: TaskChanging | CommentAdding): WindowTask {
    this.asked.push(asked);
    return this.#held(key);
  }

  #held(key: string): WindowTask {
    const held = this.tasks.get(key);
    if (held === undefined) throw new Error('Not found');
    return held;
  }

  /** The task drawn from what its form says, with one line of history that stands for the server's own. */
  #keep(task: WindowTask, said: TaskDraft, comment: string | null): WindowTask {
    const [type, status] = [
      entryCalled(this.#work, 'types', said.kind),
      entryCalled(this.#work, 'statuses', said.state),
    ];
    const { project, ...draft } = taskKept(said, type.level, status.means);
    const [means, over] = [drawnMeaning(status.means), said.parent === null ? undefined : this.tasks.get(said.parent)];
    const priority = DRAWN.find((one) => one === draft.priority) ?? null;
    const line = { field: 'title', from: task.title, to: draft.title, by: 'dev-1', at: NOW, comment } as const;
    return this.put({
      ...{ ...task, ...draft, ...means, priority, project: project ?? PROJECT.id },
      ...{ type: TYPES[type.level], kindName: type.name, statusName: status.name },
      epic: over?.type === 'epic' ? over.key : (over?.epic ?? null),
      history: [...task.history, line],
    });
  }
}
