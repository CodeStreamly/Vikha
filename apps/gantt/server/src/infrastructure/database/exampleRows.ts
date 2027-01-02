// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The rows of the example a workspace started from, deleted for good inside the transaction that keeps it without. */
import { sql, type RawBuilder } from 'kysely';
import type { ExampleRows } from '../../application/workspacePorts.ts';
import { endFinance, holdMoney } from './finance.ts';
import { holdProjects } from './projects.ts';
import type { In } from './queries.ts';
import { dropExampleWork } from './exampleWork.ts';
import { holdWork } from './workHeld.ts';

/**
 * Write in the lines of a link the project its other task stands in, for every task of these projects: once they are
 * deleted nothing else says it, and by it alone a line is cut for its reader.
 */
async function keepStood({ db, scope }: In, projects: RawBuilder<unknown>): Promise<void> {
  await sql`UPDATE task_log SET stood = jsonb_set(task_log.stood, '{project}', to_jsonb(other.project))
    FROM task_keys JOIN tasks AS other ON other.workspace_id = task_keys.workspace_id AND other.id = task_keys.task_id
    WHERE task_keys.workspace_id = ${scope} AND other.project IN (${projects})
      AND task_log.workspace_id = ${scope} AND task_log.field = 'link'
      AND task_keys.task_key = coalesce(task_log.was #>> '{}', task_log.becomes #>> '{}')`.execute(db);
}

/**
 * Delete the projects made for this reason and every task in them, once nobody saves a project or a task, with the
 * links that name one.
 */
async function deleteProjects({ db, scope }: In, reason: string): Promise<void> {
  const made = sql`SELECT project FROM project_log WHERE workspace_id = ${scope} AND action = 'project.add'
    AND comment ~ ${reason}`;
  await holdProjects({ db, scope });
  await holdWork({ db, scope });
  await keepStood({ db, scope }, made);
  await sql`DELETE FROM task_links WHERE workspace_id = ${scope} AND blocks_key IN (SELECT task_key FROM task_keys
    JOIN tasks ON tasks.workspace_id = task_keys.workspace_id AND tasks.id = task_keys.task_id
    WHERE task_keys.workspace_id = ${scope} AND tasks.project IN (${made}))`.execute(db);
  await sql`DELETE FROM tasks WHERE workspace_id = ${scope} AND project IN (${made})`.execute(db);
  await sql`DELETE FROM projects WHERE workspace_id = ${scope} AND project IN (${made})`.execute(db);
}

/**
 * Delete the example's payments, those the studio names and those added on the page for this reason, with what was paid
 * for them, once nobody saves the workspace's money; and once no payment is left the planning rates, but those a
 * procurement that stays was counted at.
 */
async function deletePayments({ db, scope }: In, { payments, recorded }: ExampleRows): Promise<void> {
  const theirs = sql`SELECT unnest(${[...payments]}::text[]) UNION SELECT payment_id FROM payment_log
    WHERE workspace_id = ${scope} AND action = 'payment.add' AND by_person = ${recorded.by}
    AND comment ~ ${recorded.reason}`;
  await holdMoney({ db, scope });
  await sql`DELETE FROM cost_payments WHERE workspace_id = ${scope} AND payment_id IN (${theirs})`.execute(db);
  await sql`DELETE FROM payments WHERE workspace_id = ${scope} AND id IN (${theirs})`.execute(db);
  await endFinance({ db, scope });
}

/**
 * Delete the example's rows of the workspace: its procurements, deleted ones too, with their history; its payments
 * with all they hold; what it decided about its problems; the time off its people asked for; the cards first filled in
 * with it; the projects made with it and every task in them, with the links that name one; the statuses and types it added that nobody changed since; its members, with what
 * they chose to be known by; and once no payment is left the planning rates, but those a person's own procurements are
 * counted at.
 *
 * @remarks
 * The count of the workspace's keys stays, so none an example's task had is ever given again.
 *
 * A person's own fee stays and names only the payments that stay. A payment's invoices, receipts and history go by
 * their keys (`on delete cascade`), and so do the links of a task and the history of time off, of a card and of a
 * project; a procurement's history has none, so it is deleted last, once the procurements found by it are gone.
 *
 * @security the projects a person was let into - of them whoever stays keeps only those the workspace still keeps; the
 * others went with the example, and so did the ones its tracker told of, which have no row of their own
 */
export async function deleteExample({ db, scope }: In, gone: ExampleRows): Promise<void> {
  const { by, reason } = gone.recorded;
  const members = [...gone.members];
  const added = sql`SELECT cost_id FROM cost_log WHERE workspace_id = ${scope} AND action = 'cost.add'
    AND by_person = ${by} AND comment ~ ${reason}`;
  await sql`DELETE FROM costs WHERE workspace_id = ${scope} AND id IN (${added})`.execute(db);
  await sql`DELETE FROM cost_log WHERE workspace_id = ${scope} AND cost_id IN (${added})`.execute(db);
  await deletePayments({ db, scope }, gone);
  for (const table of ['problem_checks', 'problem_dismissals', 'item_marks'] as const) {
    await sql`DELETE FROM ${sql.table(table)} WHERE workspace_id = ${scope} AND by_person = ${by}
      AND comment ~ ${reason}`.execute(db);
  }
  await sql`DELETE FROM time_off WHERE workspace_id = ${scope} AND id IN (SELECT time_off_id FROM time_off_log
    WHERE workspace_id = ${scope} AND position = 0 AND comment ~ ${reason})`.execute(db);
  await sql`DELETE FROM person_cards WHERE workspace_id = ${scope} AND person IN (SELECT person FROM person_card_log
    WHERE workspace_id = ${scope} AND position = 0 AND comment ~ ${reason})`.execute(db);
  await deleteProjects({ db, scope }, reason);
  await sql`UPDATE workspace_members SET updated_at = now(), access = jsonb_set(access, '{projects}',
      (SELECT coalesce(jsonb_agg(one ORDER BY place), '[]'::jsonb)
        FROM jsonb_array_elements_text(access -> 'projects') WITH ORDINALITY AS seen (one, place)
        WHERE one IN (SELECT project FROM projects WHERE workspace_id = ${scope})))
    WHERE workspace_id = ${scope} AND jsonb_typeof(access -> 'projects') = 'array'`.execute(db);
  await dropExampleWork({ db, scope });
  for (const table of ['workspace_members', 'profiles'] as const) {
    await sql`DELETE FROM ${sql.table(table)} WHERE workspace_id = ${scope} AND email = ANY(${members}::text[])`.execute(
      db,
    );
  }
}
