// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The statuses, types and priorities of a workspace's tasks as held in the database, each with where its row is. */
import { WORK_LEVELS, WORK_MEANINGS, workInOrder } from '@vikha/domain';
import { sql } from 'kysely';
import { z } from 'zod';
import type { KeptWork } from '../../domain/keptWork.ts';
import { RANKS, ranksIn, ranksOf } from './prioritiesHeld.ts';
import type { In } from './queries.ts';

/** What every entry is read with: its row's id beside the one it is known by, and whether the example added it. */
const LISTED = {
  ...{ key: z.string(), position: z.number(), isExample: z.boolean() },
  ...{ id: z.string(), name: z.string().nullable() },
};

/** The lists as read, in one row. */
const ROW = z.object({
  statuses: z.array(z.object({ ...LISTED, means: z.enum(WORK_MEANINGS) })),
  types: z.array(z.object({ ...LISTED, level: z.enum(WORK_LEVELS), statuses: z.array(z.string()).nullable() })),
  ...RANKS,
});

/** The lists held, and where each entry's row is. */
export interface WorkHeld {
  readonly work: KeptWork;
  readonly rows: z.infer<typeof ROW>;
}

/** The lists of the workspace, read in one statement, so a type names no status another change took meanwhile. */
export async function workHeld({ db, scope }: In): Promise<WorkHeld> {
  const { rows } = await sql`SELECT
    (SELECT coalesce(jsonb_agg(jsonb_build_object('key', id, 'position', position, 'id', coalesce(word, id::text),
        'isExample', is_example, 'name', name, 'means', means) ORDER BY position), '[]'::jsonb)
      FROM task_statuses WHERE workspace_id = ${scope}) AS statuses,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('key', id, 'position', position, 'id', coalesce(word, id::text),
        'isExample', is_example, 'name', name, 'level', level, 'statuses', CASE WHEN takes_every_status THEN NULL ELSE (
          SELECT coalesce(jsonb_agg(coalesce(s.word, s.id::text) ORDER BY s.position), '[]'::jsonb)
          FROM task_type_statuses AS taken JOIN task_statuses AS s ON s.id = taken.task_status_id
          WHERE taken.workspace_id = ${scope} AND taken.task_type_id = task_types.id) END) ORDER BY position), '[]'::jsonb)
      FROM task_types WHERE workspace_id = ${scope}) AS types, ${ranksOf(scope)}`.execute(db);
  const read = ROW.parse(rows[0]);
  const lists = workInOrder({
    statuses: read.statuses.map(({ id, name, means }) => ({ id, name, means })),
    types: read.types.map(({ id, name, level, statuses }) => ({ id, name, level, statuses })),
  });
  return { work: { ...lists, ...ranksIn(read) }, rows: read };
}

/** Everyone else's changes of the lists, and of the tasks that stand in them, wait until this transaction ends. */
export async function holdWork({ db, scope }: In): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('work'), hashtext((${scope})::text))`.execute(db);
}

/** The lists, with everyone else's changes of them and of the tasks that stand in them waiting until this transaction ends. */
export async function workHeldInTurn(at: In): Promise<WorkHeld> {
  await holdWork(at);
  return workHeld(at);
}
