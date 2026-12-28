// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Tasks kept in Vikha put into a throwaway database through their store, as pm-1 saves them. */
import type { TaskAdding, TaskChanging } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import type { TasksHeld, TasksWritten } from '../../src/domain/ownTasks.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import type { Scope } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeTaskSaver, makeTaskAdding } from '../ownTasks.ts';
import { COPY_WORKSPACE, startedBeside } from './databases.ts';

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

/** The store of the tasks of a workspace that keeps «Harbor». */
export async function harborIn(db: Kysely<Database>, scope: Scope = COPY_WORKSPACE): Promise<DbTasks> {
  await startWork({ db, scope });
  await new DbProjects(db, scope).add(() => ({ project: makeHarbor(), step: makeMade() }), null);
  return new DbTasks(db, scope);
}

/** Whether the save waits while another transaction holds this lock of the workspace; it is over when this answers. */
export async function waitsFor(db: Kysely<Database>, lock: string, save: () => Promise<unknown>): Promise<boolean> {
  const held = sql`SELECT pg_advisory_xact_lock(hashtext(${lock}), hashtext((${COPY_WORKSPACE})::text))`;
  const { done, hasWaited } = await startedBeside(db, (trx) => held.execute(trx), save);
  await done;
  return hasWaited;
}
