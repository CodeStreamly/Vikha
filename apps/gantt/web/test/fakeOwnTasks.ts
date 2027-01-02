// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The server's store of the tasks kept in Vikha in memory, for the page's tests, held to the shared rules. */
import {
  canonical,
  drawnMeaning,
  EMPTY_TASK,
  hoursLeft,
  isUnbegunNow,
  TASK_FIELDS,
  taskKept,
  type CommentAdding,
  type TaskDraft,
  type WorkLists,
} from '@vikha/domain';
import { entryCalled } from '@vikha/domain/testing';
import type { TaskToChange, WindowTask } from '../src/application/ownTaskChange.ts';
import type { OwnTasksStore, TaskMaking } from '../src/application/ownTasks.ts';
import type { LinkChanging, LinkMaking, SavedLink, SavedTask } from '../src/application/taskLinks.ts';
import { TaskChangedError } from '../src/application/taskRefusals.ts';
import { makeOwnTask, PROJECT } from './ownTasks.ts';
import { FakeLinks } from './taskLinks.ts';

/** The moment every task here is changed. */
const NOW = '2026-12-03T14:05';

/** How the chart draws a type of each level. */
const TYPES = { over: 'epic', task: 'task', sub: 'subtask' } as const;

/** The priorities the design system draws. */
const DRAWN = ['high', 'normal', 'low'] as const;

/** What a task says in its form; the hours left as they are shown. */
function draftOf(task: WindowTask): TaskDraft {
  const said = TASK_FIELDS.reduce<TaskDraft>(
    (draft, field) => ({ ...draft, [field]: task[field] ?? null }),
    EMPTY_TASK,
  );
  const means = isUnbegunNow(task) ? 'todo' : 'progress';
  const { estimate, spent, estimateAt = null, remaining = null } = task;
  return { ...said, remaining: hoursLeft({ estimate, spent, estimateAt, remaining, means }) };
}

/** The server's tasks in memory: a change is made over what is held now, or refused as the server refuses it. */
export class FakeOwnTasks implements OwnTasksStore {
  readonly tasks: Map<string, WindowTask>;
  readonly links: FakeLinks;
  /** Every request, in order. */
  readonly asked: (Omit<TaskMaking, 'id'> | TaskToChange | CommentAdding | LinkMaking | LinkChanging)[] = [];
  /** The id of each making, in order. */
  readonly ids: string[] = [];
  /** The key of the task each making left. */
  readonly #made = new Map<string, string>();
  readonly #work: WorkLists;

  /** The store holding these tasks of a workspace with these lists. */
  constructor(tasks: readonly WindowTask[], work: WorkLists) {
    this.tasks = new Map(tasks.map((task) => [task.key, task]));
    this.links = new FakeLinks(this.tasks);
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
  async add({ id, ...asked }: TaskMaking): Promise<SavedTask> {
    const already = this.#made.get(id);
    this.ids.push(id);
    this.asked.push(asked);
    if (already !== undefined) return this.#held(already);
    const made = makeOwnTask({ key: `AC-${String(41 + this.tasks.size)}` });
    this.#made.set(id, made.key);
    return this.#linked(this.#keep(made, { ...EMPTY_TASK, ...asked.task }, asked.comment), asked);
  }

  /** Change a task while each field is what the page read. */
  async change(key: string, asked: TaskToChange): Promise<SavedTask> {
    const held = this.#heldFor(key, asked);
    const draft = draftOf(held);
    if (canonical({ ...draft, ...asked.was }) !== canonical(draft))
      throw new TaskChangedError('This task changed', held);
    const isSame = Object.keys(asked.task).length === 0;
    return this.#linked(isSame ? held : this.#keep(held, { ...draft, ...asked.task }, asked.comment), asked);
  }

  /** Make a link between two tasks. */
  async addLink(asked: LinkMaking): Promise<SavedLink> {
    this.asked.push(asked);
    return this.links.make(asked.link);
  }

  /** Take a link away, or put it back. */
  async changeLink(id: string, asked: LinkChanging): Promise<SavedLink> {
    this.asked.push(asked);
    return this.links.turn(id, asked.action);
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

  /** The task as its links leave it, with what became of them when any was asked for. */
  #linked({ key }: WindowTask, { links }: Pick<TaskToChange, 'links'>): SavedTask {
    const linked = links && this.links.edit(key, links);
    return { ...this.#held(key), ...(linked && { linked }) };
  }

  /** The task a request names, the request noted. */
  #heldFor(key: string, asked: TaskToChange | CommentAdding): WindowTask {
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

/** The store of a server, some of its answers replaced. */
export function storeOver(server: FakeOwnTasks, over: Partial<OwnTasksStore> = {}): OwnTasksStore {
  return {
    newId: () => server.newId(),
    add: (asked) => server.add(asked),
    change: (key, asked) => server.change(key, asked),
    comment: (key, asked) => server.comment(key, asked),
    addLink: (asked) => server.addLink(asked),
    changeLink: (id, asked) => server.changeLink(id, asked),
    ...over,
  };
}
