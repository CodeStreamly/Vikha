// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp made of a task kept in Vikha, turned into what the server is asked: a task to make, the fields that
 * change, a comment.
 *
 * @remarks
 * GanttApp hands a task back whole, its history, its category and its key among the rest: those are the server's to
 * make and are not sent. What the server does not keep is refused here with a reason, never left out unsaid.
 */
import {
  canonical,
  EMPTY_TASK,
  hoursLeft,
  TASK_FIELDS,
  taskChanged,
  type CommentAdding,
  type TaskAdding,
  type TaskChanging,
  type TaskDraft,
  type TaskField,
} from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';

/** GanttApp's save of a task kept in Vikha. */
type OnItemSave = NonNullable<GanttAppProps['onItemSave']>;

/** The task as GanttApp would have it after the change. */
export type WindowTask = Parameters<OnItemSave>[0];

/**
 * The change as GanttApp tells it, and why: whether the task is made, changed, commented on, put back or moved to another
 * project.
 */
export type WindowTaskChange = Pick<Parameters<OnItemSave>[1], 'action' | 'summary' | 'comment' | 'by'>;

/** A task before and after a change made on the page. */
interface TaskEdit {
  /** The version of the task the change was made over, as the page showed it. */
  readonly shown: WindowTask;
  /** The same task without what the page showed of a save that was refused meanwhile. */
  readonly kept: WindowTask;
  readonly next: WindowTask;
}

/** These fields of the form, and no other. */
function only(draft: TaskDraft, fields: readonly TaskField[]): Partial<TaskDraft> {
  return fields.reduce<Partial<TaskDraft>>((said, field) => ({ ...said, [field]: draft[field] }), {});
}

/**
 * The key of the task this one stands under.
 *
 * @remarks
 * GanttApp's form changes the milestone of a task and leaves its `parent` as it was; only under a task is `parent` what
 * the form says.
 */
function overIt({ type, epic, parent }: WindowTask): string | null {
  return type === 'subtask' ? parent : epic;
}

/** What the form of this task says, an empty line as nothing said. */
function saidOf(task: WindowTask): TaskDraft {
  const said = TASK_FIELDS.reduce<TaskDraft>((draft, field) => {
    const value = task[field];
    return value === undefined || value === '' ? draft : { ...draft, [field]: value };
  }, EMPTY_TASK);
  return { ...said, parent: overIt(task) };
}

/** The hours left as the page shows them. */
function leftOf({ estimate, estimateAt = null, remaining = null, spent, cat }: WindowTask): number | null {
  return hoursLeft({ estimate, estimateAt, remaining, spent, means: cat === 'todo' ? 'todo' : 'progress' });
}

/** What the page shows of the form of a task before it is changed. */
function shownOf(task: WindowTask): TaskDraft {
  return { ...saidOf(task), remaining: leftOf(task) };
}

/** What the form says after; hours left that nobody ever said and nobody says now are the hours shown before. */
function wantedOf({ shown, next }: TaskEdit): TaskDraft {
  const said = saidOf(next);
  const isUnsaid = said.remaining === null && (shown.remaining ?? null) === null;
  return isUnsaid ? { ...said, remaining: leftOf(shown) } : said;
}

/** Why, as a person wrote it; null when they did not. */
function whyOf({ comment }: WindowTaskChange): string | null {
  const why = comment.trim();
  return why === '' ? null : why;
}

/**
 * Refuses what GanttApp may put on a task and the server does not keep.
 *
 * @knownIssue scope - a task's fields of the workspace's own are not kept in Vikha yet: a save that fills one is
 * refused with its reason (#503)
 */
function refuseUnkept(shown: WindowTask | null, next: WindowTask): void {
  const isSame = (field: 'values' | 'request'): boolean =>
    canonical(shown?.[field] ?? null) === canonical(next[field] ?? null);
  if (!isSame('values')) throw new Error('Fields of your own are not kept in Vikha yet');
  if (!isSame('request')) throw new Error('The request a task was made from is not kept in Vikha yet');
}

/**
 * Refuses a status or a type given by its word alone.
 *
 * @remarks
 * GanttApp puts a line of the history back by the word it holds, and a word names no entry of the workspace's lists. In
 * any other change a word may differ only because the settings gave the entry another meaning meanwhile.
 */
function refuseWords({ shown, next }: TaskEdit): void {
  if (next.status !== shown.status && next.state === shown.state)
    throw new Error('Choose the status in the task itself');
  if (next.type !== shown.type && next.kind === shown.kind) throw new Error('Choose the type in the task itself');
}

/** The task to make: what names it, and what else its form says. */
export function taskAdding(next: WindowTask, change: WindowTaskChange): TaskAdding {
  refuseUnkept(null, next);
  const said = saidOf(next);
  const { title, project, kind, state } = said;
  return {
    task: { ...only(said, taskChanged(EMPTY_TASK, said)), title, project, kind, state },
    comment: whyOf(change),
  };
}

/**
 * The fields that change, as they were shown and as they are to be; null when none does.
 *
 * @remarks
 * The days a task's work began and closed are lines of its history and no fields of its form, so GanttApp offers to put
 * one back and hands over the task as it was.
 *
 * @throws An Error when a line is put back and nothing changes: said to be put back, it would stay as it is. Also when a
 * reason is given and nothing changes: there is no line of the history to keep it on.
 */
export function taskChanging(edit: TaskEdit, change: WindowTaskChange): TaskChanging | null {
  refuseUnkept(edit.shown, edit.next);
  if (change.action === 'item.restore') refuseWords(edit);
  const [wanted, comment] = [wantedOf(edit), whyOf(change)];
  const fields = taskChanged(shownOf(edit.shown), wanted);
  if (fields.length > 0) return { was: only(shownOf(edit.kept), fields), task: only(wanted, fields), comment };
  if (change.action === 'item.restore')
    throw new Error('This line cannot be put back here: ask your agent to put it back');
  if (comment !== null) throw new Error('Nothing in the task changed: write this as a comment on it');
  return null;
}

/** The comment GanttApp put last on the task, with the message it answers. */
export function commentAdding({ comments = [] }: WindowTask): CommentAdding {
  const said = comments.at(-1);
  if (said === undefined) throw new Error('The comment has no words');
  return { text: said.text, ...(typeof said.to === 'string' ? { to: said.to } : {}) };
}
