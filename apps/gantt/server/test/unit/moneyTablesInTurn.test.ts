// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whoever writes a workspace's money settings or adds and deletes its payments takes the workspace first, then the turn
 * of its money, and only then a row of either table: so of two that do it at once neither waits for a row the other
 * holds, the second starts from what the first kept, and nobody in another workspace waits at all.
 *
 * @remarks
 * The delete of a workspace takes no turn: it holds the workspace's row as no save does, so none runs beside it
 * (PostgreSQL 17, Explicit Locking). Two at once on the real one: `test/integration/moneyInTurn.test.ts`.
 */
import assert from 'node:assert/strict';
import type { Kysely, UnknownRow } from 'kysely';
import { test } from 'vitest';
import { startingFinance } from '../../src/domain/importing.ts';
import { deleteExample } from '../../src/infrastructure/database/exampleRows.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { holdToDelete } from '../../src/infrastructure/database/workspaceRow.ts';
import { wipeRows } from '../../src/infrastructure/database/workspaceWipe.ts';
import { makeEmail, makeLogEntry } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { importedDoc, storedPayment } from '../support.ts';

/** The workspace written in. */
const SCOPE = scopeFor('workspace-1');

/** The example's rows: one payment, no member. */
const GONE = { payments: ['PL-1'], members: [], recorded: { by: makeEmail(), reason: '^Set up$' } };

/** What a statement takes: a whole table, the workspace's row, the turn of its money, or a row of the two tables. */
const TAKEN =
  /LOCK TABLE|(?<=FROM workspaces WHERE id = \S+ )FOR [A-Z ]+\b|hashtext\('payments'\)|(?<=DELETE FROM |INSERT INTO |UPDATE )"?(?:finance|payments)\b/giu;

/** The workspace saved to by a file, by hand, or by a rate taken. */
const HELD = ['FOR KEY SHARE', "hashtext('payments')"];

/** A statement that reads or writes a row of either table. */
const NAMING = /(?:from|into|update|join) "?(?:finance|payments)\b/iu;

/** A writing of this database. */
type Write = (db: Kysely<Database>) => Promise<unknown>;

/** The statements of a writing, in order. */
async function askedBy(write: Write): Promise<string[]> {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('AS statuses')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    if (text.startsWith('insert into "finance"')) return [makeSettingsRow()];
    return text.includes('FROM workspaces') ? [{ id: 'workspace-1' }] : [];
  });
  await write(db);
  return asked.map(({ text }) => text);
}

/** Everything a writing takes, each once, in the order it first takes it. */
async function takenBy(write: Write): Promise<string[]> {
  const texts = (await askedBy(write)).join('; ');
  return [...new Set(Array.from(texts.matchAll(TAKEN), ([taken]) => taken.replace('"', '').trim()))];
}

/** The settings' row as a write answers it. */
function makeSettingsRow(): UnknownRow {
  return { reporting: 'USD', rates: {}, rate_sources: {}, paid_share: '0.95', since: null };
}

/** A payment added by hand; a database that keeps nothing cannot read it back. */
async function added(db: Kysely<Database>): Promise<void> {
  const payment = { ...storedPayment('PL-1'), log: [makeLogEntry('payment.add')] as const };
  await assert.rejects(new DbPayments(db, SCOPE).add(payment, startingFinance(null)), /^RangeError: no payment /u);
}

/** The writings that run beside others in the workspace, and what each takes. */
const SAVINGS: [string, string[], Write][] = [
  [
    'a file of payments',
    [...HELD, 'finance', 'payments'],
    (db) => new DbPayments(db, SCOPE).load(importedDoc(), '2026-12-01T10:00'),
  ],
  ['a payment added by hand', [...HELD, 'finance', 'payments'], added],
  ['a rate taken', [...HELD, 'finance'], (db) => new DbPayments(db, SCOPE).keepRates(startingFinance(null))],
  [
    'an example deleted',
    ['FOR UPDATE', "hashtext('payments')", 'payments', 'finance'],
    (db) =>
      db.transaction().execute(async (trx) => {
        await holdToDelete({ db: trx, scope: SCOPE });
        await deleteExample({ db: trx, scope: SCOPE }, GONE);
      }),
  ],
];

/** The delete of a workspace, and what it takes. */
const WIPED: [string, string[], Write] = [
  'a workspace deleted',
  ['FOR UPDATE', 'finance', 'payments'],
  (db) => db.transaction().execute((trx) => wipeRows(trx, 'workspace-1')),
];

test.each([...SAVINGS, WIPED])(
  '%s takes the workspace and the turn of its money before a row of either table',
  async (_what, taken, write) => {
    assert.deepEqual(await takenBy(write), taken);
  },
);

test.each(SAVINGS)(
  '%s names neither table before the turn, and holds the settings’ row right after it',
  async (_what, _taken, write) => {
    const texts = await askedBy(write);
    const turn = texts.findIndex((text) => text.includes("hashtext('payments')"));
    assert.deepEqual([turn > 0, texts.findIndex((text) => NAMING.test(text))], [true, turn + 1]);
    assert.match(texts[turn + 1] ?? '', /^select .* from "?finance"? where .*workspace_id.* for update$/iu);
  },
);
