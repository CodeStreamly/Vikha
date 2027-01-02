// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Tasks kept in Vikha put into a throwaway database through their store, as pm-1 saves them. */
import assert from 'node:assert/strict';
import type { LinkEnds, TaskAdding, TaskChanging } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { linkedNow } from '../../src/domain/linkedNow.ts';
import { linkLines } from '../../src/domain/linkLines.ts';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import type { TasksHeld, TasksWritten } from '../../src/domain/ownTasks.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import type { Scope } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeKeptLink, makeLinksWritten } from '../links.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeChangeMade, makeTaskSaver, makeTaskAdding } from '../ownTasks.ts';
import { COPY_WORKSPACE } from './databases.ts';
import { startedBeside } from './startedBeside.ts';

/** A plan of no other task. */
const NO_PLAN = { items: [], links: [] };

/** Leaves what is written as it is. */
const asIs = (written: TasksWritten): TasksWritten => written;

/** Make this task in the store, its workspace at `acme` unless told otherwise, signed so when told; its key. */
export function made(
  store: DbTasks,
  asked: TaskAdding = makeTaskAdding(),
  address = 'acme',
  signed = asIs,
): Promise<string> {
  return store.make({
    keys: { address, tracker: new Set() },
    project: () => asked.task.project,
    make: (held, key) => signed(madeTask(held, { ...asked, key }, makeTaskSaver())),
    asked: asked.id ?? null,
  });
}

/** Change the task with this key as asked; the key it is called by then. */
export function changed(store: DbTasks, key: string, asked: TaskChanging): Promise<string> {
  const change = (held: TasksHeld): TasksWritten => changedTask(held, { ...asked, key }, makeTaskSaver());
  return store.change(change, { address: 'acme', tracker: new Set() });
}

/** Link two tasks kept in Vikha, as pm-1 does. */
export async function linked(store: DbTasks, ends: LinkEnds): Promise<void> {
  const change: Parameters<DbTasks['change']>[0] = (held, fresh) => {
    const link = makeKeptLink({ id: fresh(), ...ends });
    const lines = linkLines(linkedNow(held, NO_PLAN), { link, isThere: true, made: makeChangeMade() });
    return { about: ends.from, tasks: [], lines, links: makeLinksWritten({ made: [link] }) };
  };
  await store.change(change, { address: 'acme', tracker: new Set() });
}

/** Have each of these wait for the end of this task, in one save that no history tells of; its key. */
export function blocking(store: DbTasks, to: string, waiting: readonly string[]): Promise<string> {
  const change: Parameters<DbTasks['change']>[0] = (_, fresh) => {
    const links = makeLinksWritten({ made: waiting.map((from) => makeKeptLink({ id: fresh(), from, to })) });
    return { about: to, tasks: [], lines: [], links };
  };
  return store.change(change, { address: 'acme', tracker: new Set() });
}

/** Take this link away, or put it back, as dev-1 does a day later. */
export async function relinked(store: DbTasks, id: string, isThere: boolean): Promise<void> {
  const made = { by: 'dev-1', at: '2026-12-04T09:00', comment: null };
  const links = { made: [], removed: isThere ? [] : [{ id, by: made.by, at: made.at }], back: isThere ? [id] : [] };
  const change = (held: TasksHeld): TasksWritten => {
    const link = held.linkGone(id) ?? held.links.find((one) => one.id === id) ?? assert.fail(`no link ${id}`);
    return { about: link.from, tasks: [], lines: linkLines(linkedNow(held, NO_PLAN), { link, isThere, made }), links };
  };
  await store.change(change, { address: 'acme', tracker: new Set() });
}

/** The store of the tasks of a workspace that keeps «Harbor». */
export async function harborIn(db: Kysely<Database>, scope: Scope = COPY_WORKSPACE): Promise<DbTasks> {
  await startWork({ db, scope });
  await new DbProjects(db, scope).add(() => ({ project: makeHarbor(), step: makeMade() }), null);
  return new DbTasks(db, scope);
}

/** As many more tasks as the first one as make this many, each blocking one of the tracker's. */
export async function multiplied(db: Kysely<Database>, many: number): Promise<void> {
  await sql`WITH more AS (INSERT INTO tasks (workspace_id, project, task_type_id, task_status_id, title, made_by, made_at,
      changed_at) SELECT workspace_id, project, task_type_id, task_status_id, title, made_by, made_at, changed_at
      FROM tasks, generate_series(2, ${many}::int) RETURNING workspace_id, id),
    keyed AS (INSERT INTO task_keys (workspace_id, task_id, task_key, is_present)
      SELECT workspace_id, id, 'ACME-' || (row_number() OVER () + 1), true FROM more)
    INSERT INTO kept_links (workspace_id, kind, from_key, to_task_id)
      SELECT workspace_id, 'startAfterEnd', 'AC-1', id FROM more`.execute(db);
}

/** Every task described, in words as a save keeps them, and with a comment of a few lines. */
export async function described(db: Kysely<Database>): Promise<void> {
  await sql`UPDATE tasks SET description = rtrim(repeat('What is done. ', 100))`.execute(db);
  await sql`INSERT INTO task_comments (workspace_id, task_id, said, by_person, at)
    SELECT workspace_id, id, repeat('Said of it. ', 70), 'pm-1', made_at FROM tasks`.execute(db);
}

/** Whether the save waits while another transaction holds this lock of the workspace; it is over when this answers. */
export async function waitsFor(db: Kysely<Database>, lock: string, save: () => Promise<unknown>): Promise<boolean> {
  const held = sql`SELECT pg_advisory_xact_lock(hashtext(${lock}), hashtext((${COPY_WORKSPACE})::text))`;
  const { done, hasWaited } = await startedBeside(db, (trx) => held.execute(trx), save);
  await done;
  return hasWaited;
}
