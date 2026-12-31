// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments not settled yet on a real PostgreSQL (#564): one added with the first money settings of its workspace, left
 * open in part, taken out and put back with its history; what the database refuses by itself; and the rollback that
 * stops while anything of it is kept.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import type { TermsStep } from '../../src/application/ports.ts';
import { addedPayment, isAddedHere } from '../../src/domain/addingPayment.ts';
import { startingFinance } from '../../src/domain/importing.ts';
import { without } from '../../src/domain/recording.ts';
import { putBack, takenOut } from '../../src/domain/standing.ts';
import { termsOf, type NewPayment, type StoredTerms } from '../../src/domain/stored.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeLogEntry } from '../factories.ts';
import { AWAITED, makePaymentSent, makeQuestion, NOT_AGREED, standingChange } from '../openPayments.ts';
import { importedDoc, storedPayment } from '../support.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  rollBack,
  runFile,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';
import { constraintAgainst, paymentsLoaded } from './stores.ts';

/** The migration that keeps payments not settled yet. */
const MIGRATION = '20261230103713_payments_not_settled.sql';

/** The money settings of a workspace whose first payment is added by hand. */
const STARTING = startingFinance('2026-12-03T14:05');

/** Who changes the payments here, and when. */
const BY = { people: new Set(['pm-1']), at: '2026-12-03T14:05' };

/** A payment of the website as somebody adds it, in dollars unless said otherwise. */
function makeAdding(over: Parameters<typeof makePaymentSent>[0] = {}): NewPayment {
  return addedPayment(makePaymentSent(over), {
    ...{ ...BY, change: standingChange('payment.add'), projects: new Map([['acmewebsite', 'Acme — Website']]) },
    ...{ currencies: new Set(['USD', 'EUR']), today: '2026-12-03', paidShare: 0.95 },
  });
}

/** The line of an edit that had these terms before it. */
function editOf(before: StoredTerms): TermsStep {
  return { ...makeLogEntry('payment.edit', { comment: 'annex 2' }), before };
}

test('AC1: a payment added is read back as it was kept, under an id of our own, and starts the money of its workspace', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const adding = makeAdding();
    const added = await store.add(adding, STARTING);
    const { id, ...kept } = added;
    assert.ok(isAddedHere(id));
    assert.deepEqual([kept, await store.get(id), await store.finance()], [adding, added, STARTING]);
  });
});

test('AC1: two payments added alike are two, and leave the money settings of a payments file as they are', async () => {
  await withWorkspace(async (db) => {
    const store = await paymentsLoaded(db);
    const settings = await store.finance();
    const [one, two] = [await store.add(makeAdding(), STARTING), await store.add(makeAdding(), STARTING)];
    assert.notEqual(one.id, two.id);
    assert.deepEqual(await store.finance(), settings);
  });
});

test('the first payments file after payments added by hand brings its rates, a second one leaves them', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const { id } = await store.add(makeAdding(), STARTING);
    await store.load(importedDoc(), '2026-12-04T10:00');
    const first = await store.finance();
    await store.load({ ...importedDoc(), rates: { USD: 1 } }, '2026-12-05T10:00');
    assert.deepEqual([first?.rates, await store.finance()], [importedDoc().rates, first]);
    assert.equal((await store.get(id))?.log.length, 1);
  });
});

test('AC2 AC3 AC4: what is left open is read back, in the payment and in the line that changed it', async () => {
  await withWorkspace(async (db) => {
    const store = await paymentsLoaded(db);
    const settled = termsOf(storedPayment('PL-3'));
    const waits: StoredTerms = { ...settled, amount: AWAITED, question: makeQuestion() };
    const unknown: StoredTerms = { ...settled, amount: NOT_AGREED };
    const steps = [editOf(settled), editOf(waits)] as const;
    const first = await store.keepTerms({ id: 'PL-3', seen: 0 }, waits, steps[0]);
    const second = await store.keepTerms({ id: 'PL-3', seen: 1 }, unknown, steps[1]);
    assert.deepEqual([termsOf(first), termsOf(second), second.log], [waits, unknown, [...steps]]);
  });
});

test('AC4: a line that only answers the question keeps that question alone, and needs no reason', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const added = await store.add(makeAdding({ question: { on: 'the board decides' } }), STARTING);
    const question = { on: 'the board decides', by: 'pm-1', at: '2026-12-03T14:05' };
    const answer: TermsStep = { ...makeLogEntry('payment.edit'), before: { question } };
    const terms = without(termsOf(added), ['question']);
    const saved = await store.keepTerms({ id: added.id, seen: 1 }, terms, answer);
    assert.deepEqual([added.question, saved.question, saved.log.at(-1)], [question, undefined, answer]);
  });
});

test('AC6: a payment taken out and put back is as it was, its history whole; over an older version it is refused', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const added = await store.add(makeAdding({ question: { on: 'the board decides' } }), STARTING);
    const { id, log, ...stands } = added;
    const { out, step } = takenOut(added, 'wontCome', { ...BY, change: standingChange('payment.out') });
    const taken = await store.keepOut({ id, seen: 1 }, out, step);
    await assert.rejects(store.keepOut({ id, seen: 1 }, out, step), { name: 'ConflictError' });
    const back = putBack(taken, { ...BY, change: standingChange('payment.back') });
    const returned = await store.keepOut({ id, seen: 2 }, null, back);
    assert.deepEqual([taken.out, returned], [out, { id, ...stands, log: [...log, step, back] }]);
  });
});

test('a payment added, or taken out, in one workspace is not another’s', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbPayments(db, sql`${acme}::uuid`), new DbPayments(db, sql`${lumen}::uuid`)];
    const added = await ours.add(makeAdding(), STARTING);
    const { out, step } = takenOut(added, 'mistake', { ...BY, change: standingChange('payment.out') });
    await assert.rejects(theirs.keepOut({ id: added.id, seen: 1 }, out, step), /no payment added-/u);
    assert.deepEqual([await theirs.get(added.id), await theirs.finance()], [null, null]);
    assert.deepEqual(await ours.get(added.id), added);
  });
});

/** Each row that says two things at once, or half of one, and the rule of the database that refuses it. */
const REFUSED = [
  ['amount = null', 'payments_amount_why_check'],
  ["amount_why = 'notAgreed'", 'payments_amount_why_check'],
  ["amount = null, amount_why = 'later'", 'payments_amount_why_check'],
  ["amount = null, amount_why = 'client'", 'payments_awaited_since_check'],
  ["awaited_since = '2026-11-20'", 'payments_awaited_since_check'],
  ["question_on = 'the board'", 'payments_question_check'],
  ["question_on = '', question_by = 'pm-1', question_at = now()", 'payments_question_check'],
  ["out_kind = 'mistake', out_by = 'pm-1', out_at = now()", 'payments_out_check'],
  ["out_kind = 'mistake', out_comment = '', out_by = 'pm-1', out_at = now()", 'payments_out_check'],
  ["out_kind = 'lost', out_comment = 'x', out_by = 'pm-1', out_at = now()", 'payments_out_check'],
] as const;

test.each(REFUSED)('the database itself refuses a payment with %s', async (set, constraint) => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const change = (): Promise<unknown> => sql`update payments set ${sql.raw(set)} where id = 'PL-3'`.execute(db);
    assert.equal(await constraintAgainst(change), constraint);
  });
});

/** Write a line of the first payment's log by hand: its action, its comment and what it keeps. */
function insertLine(db: Kysely<Database>, [action, comment, before]: readonly [string, string, string | null]) {
  return sql`insert into payment_log (payment_id, at, by_person, action, summary, comment, terms_before, workspace_id)
    values ('PL-1', '2026-12-03T14:05', 'pm-1', ${action}, 's', ${comment}, ${before}::jsonb,
      (select id from workspaces))`.execute(db);
}

test('the log refuses a payment taken out with no reason, and one put back that does not say what it undid', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const refused = [
      await constraintAgainst(() => insertLine(db, ['payment.out', '', null])),
      await constraintAgainst(() => insertLine(db, ['payment.back', '', null])),
      await constraintAgainst(() => insertLine(db, ['payment.add', '', '{}'])),
      await constraintAgainst(() => insertLine(db, ['payment.edit', '', '{"title":"Launch"}'])),
      await constraintAgainst(() => insertLine(db, ['payment.add', '', null])),
    ];
    const [comment, before] = ['payment_log_comment_check', 'payment_log_terms_before_check'];
    assert.deepEqual(refused, [comment, before, before, comment, 'kept']);
  });
});

/** Assert that the rollback, after every newer one, stops with these words; the newer migrations are run again. */
async function assertRollbackStops(db: Kysely<Database>, why: RegExp): Promise<void> {
  for (const file of newerThan(MIGRATION)) await rollBack(db, file);
  await assert.rejects(rollBack(db, MIGRATION), why);
  for (const file of newerThan(MIGRATION).reverse()) await runFile(db, join(MIGRATIONS, file));
}

test('the rollback stops while a payment is taken out or a line says it was added, and nothing is lost', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const added = await store.add(makeAdding(), STARTING);
    const { out, step } = takenOut(added, 'mistake', { ...BY, change: standingChange('payment.out') });
    const taken = await store.keepOut({ id: added.id, seen: 1 }, out, step);
    await assertRollbackStops(db, /a payment has no amount, is in question or is taken out; keep this migration/u);
    const back = putBack(taken, { ...BY, change: standingChange('payment.back') });
    const returned = await store.keepOut({ id: added.id, seen: 2 }, null, back);
    await assertRollbackStops(db, /the payments log says of a payment that it was added/u);
    assert.deepEqual(await store.get(added.id), returned);
  });
}, 120_000);

test('with nothing left open the rollback loses nothing, and the migration takes the same payments again', async () => {
  await withWorkspace(async (db) => {
    const store = await paymentsLoaded(db);
    const edit = editOf(termsOf(storedPayment('PL-1')));
    const terms = { ...termsOf(storedPayment('PL-1')), amount: moneyOf(900, 'EUR') };
    const kept = await store.keepTerms({ id: 'PL-1', seen: 0 }, terms, edit);
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await rollBack(db, MIGRATION);
    for (const file of [MIGRATION, ...newerThan(MIGRATION).reverse()]) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual(await store.get('PL-1'), kept);
  });
}, 120_000);
