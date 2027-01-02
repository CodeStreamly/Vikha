// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace that keeps many records in every table where they pile up as it works, to see what a call reads of them.
 *
 * @remarks
 * Every other table is named with why it holds few, so a new table is put here or there before its test passes.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely, type RawBuilder } from 'kysely';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { described, made, multiplied } from './savedTasks.ts';

/** The tables a workspace's tasks lie in. */
const OF_TASKS = ['tasks', 'task_keys', 'kept_links', 'task_log', 'task_comments'];

/** The places of a table numbered by the database, past those it gave. */
const PLACE = sql`1000000 + n`;

/** The columns that tell one copy of a row from another, by the table: `n` is the copy's number. */
const COPIED: Readonly<Record<string, RawBuilder<unknown>>> = {
  payments: sql`'id', 'PM-' || n`,
  invoices: sql`'payment_id', 'PM-' || n`,
  receipts: sql`'payment_id', 'PM-' || n`,
  payment_log: sql`'payment_id', 'PM-' || n, 'id', ${PLACE}`,
  costs: sql`'id', 'CO-' || (1000 + n)`,
  cost_log: sql`'cost_id', 'CO-' || (1000 + n), 'id', ${PLACE}`,
  time_off: sql`'id', md5('off' || n), 'first_day', date '2024-01-01' + n, 'last_day', date '2024-01-01' + n`,
  time_off_log: sql`'id', gen_random_uuid(), 'time_off_id', md5('off' || n)`,
  item_marks: sql`'id', gen_random_uuid(), 'place', ${PLACE}, 'item', 'NO-' || n`,
  problem_dismissals: sql`'id', gen_random_uuid(), 'place', ${PLACE}, 'problem', 'overdue:NO-' || n`,
};

/** Why each other table holds few rows, or none a call reads whole. */
export const FEW: Readonly<Record<string, string>> = {
  ...{ agent_clients: 'a client is looked for by its id', agent_codes: 'a code is looked for by its digest' },
  ...{ agent_grants: 'one a person and a client', agent_key: 'one', agent_tokens: 'looked for by their digests' },
  ...{ calendars: 'empty, never read', calendar_events: 'empty, never read' },
  ...{ cost_payments: 'the payments of one fee', finance: 'one', settings: 'one' },
  file_links: 'looked for by their digests, and dropped after ten minutes, the ones of everything after a day',
  ...{ person_cards: 'one a person', person_card_log: 'a few a person', person_notes: 'one a person and an author' },
  ...{ problem_checks: 'one a check and a project', profiles: 'one a person' },
  ...{ projects: 'one a project', project_log: 'a few a project', project_priorities: 'a few a project' },
  ...{ project_rankings: 'one', task_links: 'kept from before, never read' },
  ...{ task_numbers: 'one a project', task_statuses: 'a dozen', task_types: 'a dozen', task_type_statuses: 'a dozen' },
  task_priorities: 'a dozen',
  ...{ tracker_pulls: 'one', tracker_tasks: 'read as a server starts, never by a call' },
  ...{ workspace_changes: 'one', workspace_former_addresses: 'a few', workspace_invitations: 'one a person' },
  ...{ workspace_log: 'written, never read', workspace_members: 'one a person', workspace_visits: 'one a person' },
  ...{ workspace_roles: 'a dozen', workspace_role_log: 'written, never read' },
};

/** The tables filled here. */
export const MANY_TABLES: readonly string[] = [...OF_TASKS, ...Object.keys(COPIED)];

/** Copies of a row another workspace keeps in the table, so many, as this workspace's. */
async function copied(db: Kysely<Database>, table: string, [workspace, many]: [string, number]): Promise<void> {
  const { numAffectedRows } = await sql`INSERT INTO ${sql.table(table)} OVERRIDING SYSTEM VALUE
    SELECT (jsonb_populate_record(one.kept, jsonb_build_object('workspace_id', ${workspace}::uuid, ${COPIED[table]}))).*
    FROM (SELECT base AS kept FROM ${sql.table(table)} AS base WHERE workspace_id <> ${workspace}::uuid LIMIT 1) AS one,
      generate_series(1, ${many}::int) AS n`.execute(db);
  assert.equal(numAffectedRows, BigInt(many), table);
}

/** Give the workspace so many tasks in a project of its own; no other workspace holds a task yet. */
export async function manyTasks(db: Kysely<Database>, workspace: string, many: number): Promise<void> {
  const [scope, dock] = [scopeFor(workspace), makeHarbor({ id: 'dock', name: 'Dock' })];
  await new DbProjects(db, scope).add(() => ({ project: dock, step: makeMade() }), null);
  await made(new DbTasks(db, scope), makeTaskAdding({ project: dock.id }));
  await multiplied(db, many);
  await described(db);
}

/** Give the workspace so many of every other record that piles up, each like the one another workspace keeps. */
export async function manyOthers(db: Kysely<Database>, workspace: string, many: number): Promise<void> {
  for (const table of Object.keys(COPIED)) await copied(db, table, [workspace, many]);
}
