// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rows of the tasks kept in Vikha and of the links between them as a server holds them, read again only where they
 * differ from what it holds.
 */
import type { ItemComment } from '@vikha/domain';
import { sql, type Kysely, type RawBuilder } from 'kysely';
import type { KeptLine } from '../../domain/ownTasks.ts';
import { HeldRecords } from './heldRecords.ts';
import type { LinkRow } from './linkRows.ts';
import { WorkspaceStore, type In, type Scope } from './queries.ts';
import { linesBy } from './rows.ts';
import type { Database } from './schema.ts';
import { changeOf, commentOf, type TaskRow } from './taskRows.ts';

/** A key of a task, and whether it is the one the task is called by. */
interface KeyRead {
  readonly key: string;
  readonly isPresent: boolean;
}

/** One task as read: its row, its keys in the order it got them, its history and its comments, oldest first. */
export interface TaskRead {
  /** When its row was made, in microseconds: the tasks stand in this order. */
  readonly madeAt: number;
  readonly row: TaskRow;
  readonly keys: readonly KeyRead[];
  readonly history: readonly KeptLine[];
  readonly comments: readonly ItemComment[];
}

/** The tasks as read, by the ids of their rows. */
export type TasksRead = ReadonlyMap<string, TaskRead>;

/**
 * What a server holds of a workspace's tasks, each with what it owns, and of the links between them, each by itself.
 */
export interface TasksKept {
  readonly tasks: HeldRecords<TaskRead>;
  readonly links: HeldRecords<LinkRow>;
}

/** The tasks and the links of a workspace of which none is read yet. */
export function noTasksHeld(): TasksKept {
  return {
    tasks: new HeldRecords({
      own: 'tasks',
      owned: [
        ['task_keys', 'task_id'],
        ['task_log', 'task_id'],
        ['task_comments', 'task_id'],
      ],
    }),
    links: new HeldRecords({ own: 'kept_links', owned: [] }),
  };
}

/** A store of one workspace that reads its tasks again only where they differ from what this server holds of them. */
export class TasksHeldStore extends WorkspaceStore {
  /** What this server holds of the workspace's tasks and their links. */
  protected readonly held: TasksKept;

  /** The store of this workspace's rows, over what is held of its tasks: nothing yet, unless it is given. */
  constructor(db: Kysely<Database>, scope: Scope, held: TasksKept = noTasksHeld()) {
    super(db, scope);
    this.held = held;
  }
}

/** The columns of a task's row that are read. */
const OF_TASK = [
  ...(['id', 'project', 'task_type_id', 'task_status_id', 'parent_id', 'title', 'blocked_note', 'priority'] as const),
  ...(['labels', 'assignee', 'answers_for', 'starts_on', 'due_on', 'not_before', 'not_after', 'estimate'] as const),
  ...(['estimated_on', 'remaining', 'with_ai', 'description', 'criteria', 'repo', 'components'] as const),
  ...(['agents_off_by', 'agents_off_at', 'began_on', 'closed_on', 'made_by', 'made_at', 'made_comment'] as const),
  ...(['made_agent', 'changed_at'] as const),
] as const;

/** The columns of a line of a history that are read. */
const OF_LINE = [
  ...(['task_id', 'field', 'was', 'becomes', 'was_means', 'becomes_means', 'by_person', 'agent', 'at'] as const),
  ...(['comment', 'link_id', 'link_kind', 'link_name', 'link_side', 'stood'] as const),
] as const;

/** The columns of a link that are read. */
const OF_LINK = [
  ...(['id', 'place', 'kind', 'from_task_id', 'from_key', 'to_task_id', 'to_key'] as const),
  ...(['made_by', 'made_agent', 'made_at', 'removed_at'] as const),
] as const;

/** The columns of a comment that are read. */
const OF_COMMENT = ['id', 'task_id', 'thread_id', 'said', 'by_person', 'agent', 'at'] as const;

/** When a row was made, in microseconds: a moment as JavaScript keeps it has only thousandths of a second. */
const MADE_AT: RawBuilder<string> = sql<string>`(extract(epoch FROM created_at) * 1000000)::bigint`;

/** Only the rows of these tasks. */
const ofTasks = (ids: readonly string[]): RawBuilder<boolean> => sql<boolean>`task_id = ANY(${[...ids]}::uuid[])`;

/** What the tasks with these ids own, each kind by the id of its task, one query a table. */
async function ownedBy(
  { db, scope }: In,
  ids: readonly string[],
): Promise<{ readonly [Kind in 'keys' | 'history' | 'comments']: ReadonlyMap<string, TaskRead[Kind]> }> {
  const keys = db
    .selectFrom('task_keys')
    .select(['task_id', 'task_key', 'is_present'])
    .where('workspace_id', '=', scope);
  const lines = db.selectFrom('task_log').select(OF_LINE).where('workspace_id', '=', scope);
  const said = db.selectFrom('task_comments').select(OF_COMMENT).where('workspace_id', '=', scope);
  const theirs = ofTasks(ids);
  const taskOf = (row: { readonly task_id: string }): string => row.task_id;
  return {
    keys: linesBy(await keys.where(theirs).orderBy('created_at').orderBy('task_key').execute(), taskOf, (row) => ({
      key: row.task_key,
      isPresent: row.is_present,
    })),
    history: linesBy(await lines.where(theirs).orderBy('place').execute(), taskOf, changeOf),
    comments: linesBy(await said.where(theirs).orderBy('place').execute(), taskOf, commentOf),
  };
}

/** What the task with this id owns of one kind; nothing when it owns none. */
const ownOf = <Line>(kind: ReadonlyMap<string, readonly Line[]>, id: string): readonly Line[] => kind.get(id) ?? [];

/** The tasks with these ids, each with what it owns. */
async function tasksWith(at: In, ids: readonly string[]): Promise<TasksRead> {
  const { db, scope } = at;
  const rows = await db
    .selectFrom('tasks')
    .select([...OF_TASK, MADE_AT.as('placed')])
    .where('workspace_id', '=', scope)
    .where(sql<boolean>`id = ANY(${ids}::uuid[])`)
    .execute();
  const { keys, history, comments } = await ownedBy(at, ids);
  return new Map(
    rows.map(({ placed, ...row }) => [
      row.id,
      {
        ...{ madeAt: Number(placed), row, keys: ownOf(keys, row.id) },
        ...{ history: ownOf(history, row.id), comments: ownOf(comments, row.id) },
      },
    ]),
  );
}

/** The tasks as they are now, only those read that differ from what is held. */
export function tasksRead(at: In, held: HeldRecords<TaskRead>): Promise<TasksRead> {
  return held.now(at, (ids) => tasksWith(at, ids));
}

/** The links with these ids, those taken away too. */
async function linksWith({ db, scope }: In, ids: readonly string[]): Promise<ReadonlyMap<string, LinkRow>> {
  const links = db.selectFrom('kept_links').select(OF_LINK).where('workspace_id', '=', scope);
  const rows = await links.where(sql<boolean>`id = ANY(${ids}::uuid[])`).execute();
  return new Map(rows.map((row) => [row.id, row]));
}

/** The links as they are now, in the order they were made, only those read that differ from what is held. */
export async function linksRead(at: In, held: HeldRecords<LinkRow>): Promise<LinkRow[]> {
  const links = await held.now(at, (ids) => linksWith(at, ids));
  return [...links.values()].sort((one, other) => Number(one.place) - Number(other.place));
}
