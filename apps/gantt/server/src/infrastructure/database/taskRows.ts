// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Rows of the tasks kept in Vikha read into the domain's shapes, and a task written as a row. */
import {
  priorityOf,
  TASK_FIELDS,
  WORK_MEANINGS,
  type FieldChange,
  type ItemComment,
  type TaskDraft,
  type TaskHistoryField,
} from '@vikha/domain';
import { sql, type Insertable, type RawBuilder, type Selectable } from 'kysely';
import { z } from 'zod';
import type { KeptLine, OwnTask, TaskLine } from '../../domain/ownTasks.ts';
import { minuteOf } from './connection.ts';
import type { TaskTables } from './decisionTables.ts';
import { linkColumns, linkLineOf } from './linkRows.ts';
import { heldUnder } from './rows.ts';
import type { WorkHeld } from './workHeld.ts';

/** A task's row, but for what only the database reads. */
export type TaskRow = Omit<Selectable<TaskTables['tasks']>, 'workspace_id' | 'asked_as' | 'created_at' | 'updated_at'>;

/** The keys of tasks by the ids of their rows, and those of each task's former ones. */
export interface KeysHeld {
  readonly keyOf: ReadonlyMap<string, string>;
  readonly formerOf: ReadonlyMap<string, readonly string[]>;
}

/** The id an entry of a list is known by, found by its row's. */
type Known = ReadonlyMap<string, string>;

/** The rows of the statuses and the types. */
type ListedRows = Pick<WorkHeld['rows'], 'statuses' | 'types'>;

/** What a task's row says of the lists by the ids of their rows. */
interface ListsKnown {
  readonly statuses: Known;
  readonly types: Known;
  /** The priority a task in this row has: its own, the one a new task of its project gets, or none on its type's level. */
  readonly priority: (row: Pick<TaskRow, 'project' | 'priority' | 'task_type_id'>) => string | null;
}

/** The ids the statuses and the types are known by, found by their rows', and which priority a task's row says. */
export function knownBy({ rows, work }: Pick<WorkHeld, 'work'> & { readonly rows: ListedRows }): ListsKnown {
  const byKey = (list: readonly { readonly key: string; readonly id: string }[]): Known =>
    new Map(list.map(({ key, id }) => [key, id]));
  const ranked = new Set(rows.types.filter(({ level }) => level === 'task').map(({ key }) => key));
  return {
    ...{ statuses: byKey(rows.statuses), types: byKey(rows.types) },
    priority: ({ project, priority, task_type_id: type }) =>
      ranked.has(type) ? priorityOf(work, work.choices.get(project), priority) : priority,
  };
}

/** Hours as a number, or none. */
function hoursOf(text: string | null): number | null {
  return text === null ? null : Number(text);
}

/** The form of the task in this row. */
function draftOf(row: TaskRow, { keyOf }: Pick<KeysHeld, 'keyOf'>, known: ListsKnown): TaskDraft {
  const { title, project, labels, assignee, description, criteria, repo, components } = row;
  return {
    ...{ title, project, labels, assignee, description, criteria, repo, components },
    priority: known.priority(row),
    kind: heldUnder(known.types, row.task_type_id),
    state: heldUnder(known.statuses, row.task_status_id),
    parent: row.parent_id === null ? null : heldUnder(keyOf, row.parent_id),
    ...{ blockedNote: row.blocked_note, owner: row.answers_for, start: row.starts_on, due: row.due_on },
    ...{ notBefore: row.not_before, notAfter: row.not_after },
    ...{ estimate: hoursOf(row.estimate), remaining: hoursOf(row.remaining) },
    ai: row.with_ai ? true : null,
    agents: row.agents_off_at === null ? null : false,
  };
}

/** The task in this row. */
export function taskOf(row: TaskRow, keys: KeysHeld, known: ListsKnown): OwnTask {
  const { agents_off_at: offAt, made_at: madeAt } = row;
  return {
    key: heldUnder(keys.keyOf, row.id),
    formerKeys: keys.formerOf.get(row.id) ?? [],
    draft: draftOf(row, keys, known),
    ...{ estimateAt: row.estimated_on, beganSaid: row.began_on, closed: row.closed_on },
    agentsBy: offAt === null ? null : { by: row.agents_off_by, at: minuteOf(offAt) },
    made: {
      ...{ by: row.made_by, at: minuteOf(madeAt), comment: row.made_comment },
      ...(row.made_agent === null ? {} : { agent: row.made_agent }),
    },
  };
}

/** Where the rows a task names are: its own, the task's over it, its type's and its status's. */
interface TaskPlace {
  readonly id: string;
  readonly parent: string | null;
  readonly type: string;
  readonly status: string;
}

/** The row of the task at its place, changed at this minute, but the workspace it belongs to. */
export function rowOf(
  { draft, estimateAt, beganSaid, closed, agentsBy, made }: OwnTask,
  place: TaskPlace,
  at: string,
): Omit<Insertable<TaskTables['tasks']>, 'workspace_id'> {
  const { title, project, priority, labels, assignee, estimate, remaining } = draft;
  const { description, criteria, repo, components } = draft;
  return {
    ...{ id: place.id, parent_id: place.parent },
    ...{ task_type_id: place.type, task_status_id: place.status },
    ...{ title, project, priority, labels, assignee, estimate, remaining, description, criteria, repo, components },
    ...{ blocked_note: draft.blockedNote, answers_for: draft.owner, starts_on: draft.start, due_on: draft.due },
    ...{ not_before: draft.notBefore, not_after: draft.notAfter, estimated_on: estimateAt },
    ...{ with_ai: draft.ai === true, began_on: beganSaid, closed_on: closed },
    ...{ agents_off_by: agentsBy?.by ?? null, agents_off_at: agentsBy?.at ?? null },
    ...{ made_by: made.by, made_at: made.at, made_comment: made.comment, made_agent: made.agent ?? null },
    changed_at: at,
  };
}

/** The columns a change of a task may write over. */
const CHANGED = [
  ...(['project', 'task_type_id', 'task_status_id', 'parent_id', 'title', 'blocked_note'] as const),
  ...(['priority', 'labels'] as const),
  ...(['assignee', 'answers_for', 'starts_on', 'due_on', 'not_before', 'not_after'] as const),
  ...(['estimate', 'estimated_on', 'remaining', 'with_ai', 'description', 'criteria', 'repo'] as const),
  ...(['components', 'agents_off_by', 'agents_off_at', 'began_on', 'closed_on'] as const),
];

/**
 * The fields of a history but the two planned days, whose lines the chart reads with the day itself.
 *
 * @remarks
 * A line is kept for good: a field no form has any more, such as `blocks` of before links, is read on.
 */
const FIELDS = [
  ...TASK_FIELDS.filter((field) => field !== 'kind' && field !== 'state' && field !== 'start' && field !== 'due'),
  ...(['type', 'status', 'epic', 'blocks', 'began', 'closed'] as const),
] satisfies readonly TaskHistoryField[];

/** A line of a history as its row keeps it. */
const VALUE = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]);

/** A day of a history, or none. */
const DAY = z.string().nullable();

/** What a status meant. */
const MEANS = z.enum(WORK_MEANINGS);

/** A line's row. */
type LineRow = Omit<Selectable<TaskTables['task_log']>, 'id' | 'place' | 'workspace_id' | 'created_at'>;

/** What the statuses meant, on a line of a status alone: both are kept of it, or neither. */
function meansOf({ was_means: was, becomes_means: becomes }: LineRow): Pick<FieldChange, 'fromMeans' | 'toMeans'> {
  return was === null ? {} : { fromMeans: MEANS.parse(was), toMeans: MEANS.parse(becomes) };
}

/** The line in this row. */
export function changeOf(row: LineRow): KeptLine {
  const { field, was, becomes, by_person: by, agent, comment } = row;
  const made = { by, at: minuteOf(row.at), comment, ...(agent === null ? {} : { agent }) };
  if (field === 'link') return { ...linkLineOf(row), ...made };
  if (field === 'start' || field === 'due') return { field, from: DAY.parse(was), to: DAY.parse(becomes), ...made };
  return {
    field: z.enum(FIELDS).parse(field),
    from: VALUE.parse(was),
    to: VALUE.parse(becomes),
    ...meansOf(row),
    ...made,
  };
}

/** The row of this line of the task's history, but the workspace it belongs to. */
export function lineRow(
  change: TaskLine['change'],
  task: string,
): Omit<Insertable<TaskTables['task_log']>, 'workspace_id'> {
  const [was, becomes] = 'fromMeans' in change ? [change.fromMeans, change.toMeans] : [];
  return {
    ...{ task_id: task, field: change.field },
    ...{ was: JSON.stringify(change.from), becomes: JSON.stringify(change.to) },
    ...{ was_means: was ?? null, becomes_means: becomes ?? null },
    ...{ by_person: change.by, agent: change.agent ?? null, at: change.at, comment: change.comment ?? null },
    ...linkColumns(change.field === 'link' ? change : null),
  };
}

/** The comment in this row. */
export function commentOf(
  row: Omit<Selectable<TaskTables['task_comments']>, 'place' | 'workspace_id' | 'created_at'>,
): ItemComment {
  const { id, at, by_person: by, agent, said: text, thread_id: to } = row;
  return { id, at: minuteOf(at), by, text, ...(agent === null ? {} : { agent }), ...(to === null ? {} : { to }) };
}

/** Every column a change may write over, taken from the row that was to be inserted; the last change never goes back. */
export function changedColumns(): Record<string, RawBuilder<unknown>> {
  return {
    ...Object.fromEntries(CHANGED.map((column) => [column, sql.ref(`excluded.${column}`)])),
    changed_at: sql`greatest(tasks.changed_at, excluded.changed_at)`,
  };
}
