// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Thousands of rows written at once, a file of payments, a calendar read for the first time, what every project chose of
 * the priorities and the links of one save, are kept whole, and no statement names more values than PostgreSQL takes.
 *
 * @remarks
 * The database is a stand-in that refuses such a statement (`test/scriptedDatabase.ts`). The tasks are in
 * `test/integration/manyTasks.test.ts`.
 */
import assert from 'node:assert/strict';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import type { PriorityChanging } from '../../src/application/ports.ts';
import type { TakenIn } from '../../src/domain/takingIn.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTakenEvents } from '../../src/infrastructure/database/takenEvents.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { readAt } from '../calendars.ts';
import { makeKeptLink, makeLinksWritten } from '../links.ts';
import { makeChoice } from '../priorities.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { AT_ACME } from '../scriptedTasks.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { makeMoving } from '../work.ts';

/** The workspace written in. */
const SCOPE = scopeFor('workspace-1');

/** More rows of any of these tables than one statement can name whole. */
const MANY = 14_000;

/** How many rows were put into each table while `write` ran, by the table. */
async function writtenBy(write: (db: Kysely<Database>) => Promise<unknown>): Promise<Record<string, number>> {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('FROM workspaces')) return [{ id: 'workspace-1' }];
    if (text.includes('AS statuses')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    return text.startsWith('insert into "calendars"') ? [{ id: 'calendar-1' }] : [];
  });
  await write(db);
  const rows = new Map<string, number>();
  for (const { text } of asked) {
    const table = /^insert into "(\w+)"/u.exec(text)?.[1];
    if (table !== undefined) rows.set(table, (rows.get(table) ?? 0) + text.split('), (').length);
  }
  return Object.fromEntries(rows);
}

/** So many payments, each with an invoice and money received. */
function makeManyPayments(): StoredPayment[] {
  const one = storedPayment('PL-1');
  const [invoice, receipt] = [one.invoices.slice(0, 1), one.received.slice(0, 1)];
  assert.deepEqual([invoice.length, receipt.length], [1, 1]);
  return Array.from({ length: MANY }, (_, n) => ({
    ...one,
    id: `PL-${String(n)}`,
    invoices: invoice,
    received: receipt,
  }));
}

/** So many events of a calendar, each a time off that begins with it. */
function makeManyTaken(): TakenIn[] {
  const off = { off: makeKeptTimeOff(), step: { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' } };
  return Array.from({ length: MANY }, (_, n) => ({ event: `event ${String(n)}`, person: 'dev-1', off }));
}

test('a file of thousands of payments is kept whole, with its invoices and what was received', async () => {
  const file = { ...importedDoc(), payments: makeManyPayments() };
  const written = await writtenBy((db) => new DbPayments(db, SCOPE).load(file, '2026-12-01T10:00'));
  assert.deepEqual(written, { finance: 1, payments: MANY, invoices: MANY, receipts: MANY });
});

test('a calendar of thousands of events is taken in whole, with the time off each begins and its first step', async () => {
  const written = await writtenBy((db) =>
    new DbTakenEvents(db, SCOPE).take('team-calendar', makeManyTaken(), readAt()),
  );
  assert.deepEqual(written, { calendars: 1, time_off: MANY, time_off_log: MANY, calendar_events: MANY });
});

test('what thousands of projects chose of the priorities is kept whole, in one change', async () => {
  const choices = new Map(Array.from({ length: MANY / 2 }, (_, n) => [`project-${String(n)}`, makeChoice()]));
  const change: PriorityChanging = ({ work }) => ({
    work: { ...work, choices },
    gets: () => null,
    summary: 'Each project chose',
  });
  const written = await writtenBy((db) =>
    new DbWork(db, SCOPE).rank(change, { by: 'pat', comment: '', moving: makeMoving() }),
  );
  assert.deepEqual(written, { project_priorities: MANY, workspace_log: 1 });
});

test('thousands of links made in one save are kept whole', async () => {
  const made = Array.from({ length: MANY }, (_, n) =>
    makeKeptLink({ id: `link-${String(n)}`, from: `AC-${String(n)}` }),
  );
  const change = { about: 'ACME-2', tasks: [], lines: [], links: makeLinksWritten({ made }) };
  const written = await writtenBy((db) => new DbTasks(db, SCOPE).change(() => change, AT_ACME));
  assert.deepEqual(written, { kept_links: MANY });
});
