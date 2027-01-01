// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changes of a workspace's priorities, and of what a project chose of them, in the database.
 *
 * @remarks
 * A workspace keeps no row until its first change, which writes the whole list: from then on the rows are the list. One
 * it started with is known outside by its word, any other by its row's id, and a task and a project's choice keep that
 * same id.
 */
import { randomUUID } from 'node:crypto';
import { canonical, type PriorityChoice, type WorkPriority } from '@vikha/domain';
import { sql, type InsertObject } from 'kysely';
import type { PriorityChanging, WorkReason } from '../../application/ports.ts';
import type { KeptWork } from '../../domain/keptWork.ts';
import { firstsBefore, rankedAnew } from '../../domain/movedPriorities.ts';
import type { OwnTask } from '../../domain/ownTasks.ts';
import { filled } from '../../domain/values.ts';
import type { HeldRecords } from './heldRecords.ts';
import { ownProjects } from './ownProjects.ts';
import type { In } from './queries.ts';
import type { Database } from './schema.ts';
import { writeTasks } from './tasks.ts';
import { tasksHeld } from './tasksHeld.ts';
import type { TaskRead } from './tasksRead.ts';
import { workHeld, type WorkHeld } from './workHeld.ts';
import { keepLine } from './workspaceLog.ts';

/** What the row of a priority keeps. */
type ListRow = InsertObject<Database, 'task_priorities'>;

/** The columns of a priority's row that a change may write over: never the word it is known by. */
const CHANGED = ['position', 'name', 'color', 'note', 'is_first', 'is_example'] as const;

/** The list after a change, and whether the example made it. */
interface Listed {
  readonly after: KeptWork;
  readonly isExample: boolean;
}

/**
 * The list after a change as rows, each over the one it has or new; one the workspace started with by its word, and one
 * that is new or other now its changer's.
 */
function listRows({ scope }: In, { work: before, rows }: WorkHeld, { after, isExample }: Listed): ListRow[] {
  const held = new Map(rows.priorities.map((row) => [row.id, row]));
  const were = new Map(before.priorities.map((one) => [one.id, canonical(one)]));
  const isExamples = (one: WorkPriority): boolean =>
    were.get(one.id) === canonical(one) ? held.get(one.id)?.isExample === true : isExample;
  return after.priorities.map((one, position) => {
    const { id, ...entry } = one;
    const isStarting = held.get(id)?.key !== id && were.has(id);
    const key = held.get(id)?.key ?? (isStarting ? randomUUID() : id);
    const place = { workspace_id: scope, position, word: isStarting ? id : null, is_first: id === after.priority };
    return { id: key, ...entry, ...place, is_example: isExamples(one) };
  });
}

/**
 * Write the list whole, in one statement.
 *
 * @remarks
 * The rows gone are deleted first, so another may take the name; the one a new task got stops being it first, since at
 * no moment may a workspace have two.
 */
async function writeList(at: In, held: WorkHeld, listed: Listed): Promise<void> {
  const [{ db, scope }, { work: before, rows }, { after }] = [at, held, listed];
  const [had, now] = [before, after].map(({ priorities, priority }) => canonical({ priorities, priority }));
  if (had === now) return;
  const gone = rows.priorities.filter(({ id }) => !after.priorities.some((one) => one.id === id));
  if (gone.length > 0) {
    const keys = gone.map(({ key }) => key);
    await sql`DELETE FROM task_priorities WHERE workspace_id = ${scope} AND id = ANY(${keys}::uuid[])`.execute(db);
  }
  if (rows.priorities.length > 0 && before.priority !== after.priority) {
    await sql`UPDATE task_priorities SET is_first = false WHERE workspace_id = ${scope} AND is_first`.execute(db);
  }
  const replaced = Object.fromEntries(CHANGED.map((column) => [column, sql.ref(`excluded.${column}`)]));
  const insert = db.insertInto('task_priorities').values(listRows(at, held, listed));
  await insert.onConflict((on) => on.column('id').doUpdateSet({ ...replaced, updated_at: sql`now()` })).execute();
}

/** The rows of what a project chose: one a priority. */
function choiceRows(
  { scope }: In,
  project: string,
  choice: PriorityChoice | undefined,
): InsertObject<Database, 'project_priorities'>[] {
  if (choice === undefined) return [];
  const { ids, first, notes } = choice;
  return ids.map((id) => ({
    ...{ workspace_id: scope, project, priority: id },
    ...{ is_first: id === first, note: notes[id] ?? null },
  }));
}

/** Write what the projects chose where it is another now, in place of what was held. */
async function writeChoices(at: In, { choices: before }: KeptWork, { choices: after }: KeptWork): Promise<void> {
  const { db, scope } = at;
  const isOther = (project: string): boolean => canonical(before.get(project)) !== canonical(after.get(project));
  const others = [...new Set([...before.keys(), ...after.keys()])].filter(isOther);
  if (others.length === 0) return;
  await sql`DELETE FROM project_priorities WHERE workspace_id = ${scope}
    AND project = ANY(${others}::text[])`.execute(db);
  const rows = others.flatMap((project) => choiceRows(at, project, after.get(project)));
  if (rows.length > 0) await db.insertInto('project_priorities').values(rows).execute();
}

/**
 * Give every task nobody chose a priority for the one it was shown with, in the projects where a new task gets another
 * from now on; it stays as it was, so nothing is told of it.
 */
async function keepFirsts(
  { db, scope }: In,
  { rows }: WorkHeld,
  firsts: ReturnType<typeof firstsBefore>,
): Promise<void> {
  if (firsts.length === 0) return;
  const [projects, priorities] = [firsts.map(([project]) => project), firsts.map(([, priority]) => priority)];
  const types = rows.types.filter(({ level }) => level === 'task').map(({ key }) => key);
  await sql`UPDATE tasks SET priority = former.priority, updated_at = now()
    FROM unnest(${projects}::text[], ${priorities}::text[]) AS former (project, priority)
    WHERE tasks.workspace_id = ${scope} AND tasks.project = former.project AND tasks.priority IS NULL
      AND tasks.task_type_id = ANY(${types}::uuid[])`.execute(db);
}

/** A change of the priorities, who makes it and why, and the tasks as this server holds them. */
interface Ranking {
  readonly change: PriorityChanging;
  readonly why: WorkReason;
  readonly held: HeldRecords<TaskRead>;
}

/** The tasks as they are held, with the ids of their rows. */
interface TasksThen {
  readonly tasks: readonly OwnTask[];
  readonly ids: ReadonlyMap<string, string>;
}

/** Keep the tasks a change gives another priority, and those nobody chose one for where a new task gets another. */
async function moveRanks(
  at: In,
  { before, tasks: { tasks, ids } }: { readonly before: WorkHeld; readonly tasks: TasksThen },
  { work: after, gets, made }: ReturnType<PriorityChanging> & { readonly made: Parameters<typeof rankedAnew>[2] },
): Promise<void> {
  const moved = rankedAnew(tasks, { before: before.work, after, gets }, made);
  await writeTasks(at, moved, { ids, work: before, at: made.at });
  await keepFirsts(at, before, firstsBefore(tasks, before.work, after));
}

/** Keep what the change makes of the lists held, in the transaction that holds everyone else's changes off; the lists after it. */
export async function rankWork(
  at: In,
  before: WorkHeld,
  { change, why: { moving, isExample = false, ...why }, held }: Ranking,
): Promise<KeptWork> {
  const [tasks, own] = [await tasksHeld(at, before, held), await ownProjects(at)];
  const made = change({ work: before.work, tasks: tasks.tasks, projects: new Set(own.keys()) }, randomUUID());
  const { summary, work } = made;
  if (summary === null) return before.work;
  await moveRanks(at, { before, tasks }, { ...made, made: { ...moving, comment: filled(why.comment) } });
  await writeList(at, before, { after: work, isExample });
  await writeChoices(at, before.work, work);
  await keepLine(at, { ...why, summary });
  return (await workHeld(at)).work;
}
