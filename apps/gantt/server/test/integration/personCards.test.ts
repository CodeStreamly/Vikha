// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cards a workspace keeps on a real PostgreSQL (#12): each as it stands now with every change in order and what the
 * changed fields were, changed only when nobody changed it since it was opened, each workspace reading only its own, a
 * delete of the workspace taking them, and what the database itself refuses.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { ConflictError } from '../../src/domain/conflict.ts';
import { changedCard, type CardSent, type ChangedCard, type KeptCard } from '../../src/domain/keepingCards.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import {
  makeAgreement,
  makeCardChanging,
  makeCardFields,
  makeCardSent,
  makeCardStep,
  makeCountry,
  makeKeptCard,
  makeWeek,
} from '../cards.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  queriesOf,
  rollBack,
  runFile,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';
import { assertDeleteTakesOurs, constraintAgainst } from './stores.ts';

/** The migration that keeps cards and notes. */
const PERSON_CARDS = '20261223120014_person_cards.sql';

/** The migration that keeps the working weeks. */
const PERSON_WEEKS = '20261223122017_person_weeks.sql';

/** The migration that keeps the countries. */
const PUBLIC_HOLIDAYS = '20261223123746_public_holidays.sql';

/** The migration that keeps the days of leave. */
const LEAVE_DAYS = '20261223125202_leave_days.sql';

/** Pat's change of the card held to these fields. */
function changedTo(...over: Parameters<typeof makeCardSent>): (held: KeptCard | null) => ChangedCard {
  return (held) => changedCard(held, makeCardSent(...over), makeCardChanging());
}

test('AC1 AC2: a card filled in and changed is read back as it stands, with each change and what it changed', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCards(db, COPY_WORKSPACE);
    await store.change({ id: 'dev-1', seen: 0 }, changedTo({ role: '', tz: '' }));
    const agreed = await store.change({ id: 'dev-1', seen: 1 }, changedTo({ tz: '', ...makeAgreement() }));
    const { contract, contractFrom, contractTo } = makeKeptCard({
      contract: 'none',
      contractFrom: null,
      contractTo: null,
    });
    const log = [
      makeCardStep({ before: { email: '', chat: '' } }),
      makeCardStep({ before: { role: '', contract, contractFrom, contractTo, terms: '' } }),
    ];
    assert.deepEqual(agreed, makeKeptCard({ tz: '', log }));
    assert.deepEqual(await store.all(), [agreed]);
  });
});

/** Dana's card as read back after each of two changes of it, first to `one`, then to `other`. */
function readAfterEach(one: Partial<CardSent>, other: Partial<CardSent>): Promise<(KeptCard | undefined)[]> {
  return withWorkspace(async (db) => {
    const store = new DbCards(db, COPY_WORKSPACE);
    await store.change({ id: 'dev-1', seen: 0 }, changedTo(one));
    const [first] = await store.all();
    await store.change({ id: 'dev-1', seen: 1 }, changedTo(other));
    const [second] = await store.all();
    return [first, second];
  });
}

/** What a card holds from a day on: the test of it, its field, and two of them, the earlier first. */
const FROM_DAYS = [
  [
    '#424 AC2: the weeks set for a person are read back in their order, and the history holds what they were',
    'weeks',
    () => [makeWeek({ hours: [7.5, 7.5, 0, 0, 24, 0.25, 0] }), makeWeek({ from: '2026-12-14' })],
  ],
  [
    '#425 AC5: the countries set for a person are read back in their order, and the history holds what they were',
    'countries',
    () => [makeCountry(), makeCountry({ from: '2027-01-04', country: null })],
  ],
] as const;

for (const [name, field, makeBoth] of FROM_DAYS) {
  test(name, async () => {
    const [first, later] = makeBoth();
    const [, kept] = await readAfterEach({ [field]: [later, first] }, { [field]: [first] });
    assert.deepEqual([kept?.[field], kept?.log[1]?.before], [[first], { [field]: [first, later] }]);
  });
}

test('#426 AC1: the days of leave set for a person are read back to a tenth, and the history holds what they were', async () => {
  const [set, cleared] = await readAfterEach({ leave: { days: 25.5 } }, { leave: null });
  assert.deepEqual([set?.leave, cleared?.leave], [{ days: 25.5 }, null]);
  assert.deepEqual(cleared?.log[1]?.before, { leave: { days: 25.5 } });
});

test('AC6: a card changed since it was opened, or whose change is refused, stays as it was', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCards(db, COPY_WORKSPACE);
    const kept = await store.change({ id: 'dev-1', seen: 0 }, changedTo());
    await assert.rejects(store.change({ id: 'dev-1', seen: 0 }, changedTo({ role: 'Lead' })), ConflictError);
    await assert.rejects(store.change({ id: 'dev-1', seen: 1 }, changedTo()), RefusedError);
    assert.deepEqual(await store.all(), [kept]);
  });
});

/** The cards over connections already open, so that two changes begin at the same moment, neither waiting to connect. */
async function connectedCards(db: Kysely<Database>): Promise<DbCards> {
  const store = new DbCards(db, COPY_WORKSPACE);
  await Promise.all([store.all(), store.all()]);
  return store;
}

test('AC6: of two who fill in one card at once, the second is told that it changed', async () => {
  await withWorkspace(async (db) => {
    const store = await connectedCards(db);
    const told = (change: Promise<unknown>): Promise<string> =>
      change.then(
        () => 'changed',
        (refusal: unknown) => String(refusal),
      );
    const both = await Promise.all([
      told(store.change({ id: 'dev-1', seen: 0 }, changedTo({ role: 'Lead' }))),
      told(store.change({ id: 'dev-1', seen: 0 }, changedTo({ role: 'Head' }))),
    ]);
    const why =
      'This card changed since you opened it: 2026-12-03T14:05 pm-1. Reload the page and enter your change again.';
    assert.deepEqual(both.toSorted(), [`ConflictError: ${why}`, 'changed']);
    assert.equal((await store.all())[0]?.log.length, 1);
  });
});

test('two workspaces keep the card of one person apart, and the delete of one takes its own alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbCards(db, scopeFor(acme)), new DbCards(db, scopeFor(lumen))];
    await ours.change({ id: 'dev-1', seen: 0 }, changedTo());
    const keep = () => theirs.change({ id: 'dev-1', seen: 0 }, changedTo({ role: 'Lead' }));
    await assertDeleteTakesOurs(db, acme, { ours, theirs, keep });
  });
});

/** What the database refuses a card with this agreement for: the constraint's name. */
function refusedBy(db: Kysely<Database>, ...over: Parameters<typeof makeAgreement>): Promise<string> {
  const changed = { card: makeCardFields(...over), step: makeCardStep() };
  return constraintAgainst(() => new DbCards(db, COPY_WORKSPACE).change({ id: 'dev-1', seen: 0 }, () => changed));
}

test('the database itself refuses days of an agreement out of order, and days of none', async () => {
  await withWorkspace(async (db) => {
    assert.deepEqual(
      [await refusedBy(db, { contractTo: '2025-12-31' }), await refusedBy(db, { contract: 'none' })],
      ['person_cards_days_in_order', 'person_cards_days_of_an_agreement'],
    );
  });
});

test('one card and twenty are read in the same number of queries', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCards(db, COPY_WORKSPACE);
    const read = (): Promise<number> => queriesOf(db, (counting) => new DbCards(counting, COPY_WORKSPACE).all());
    await store.change({ id: 'dev-1', seen: 0 }, changedTo());
    const one = await read();
    for (let n = 2; n <= 20; n += 1) await store.change({ id: `dev-${String(n)}`, seen: 0 }, changedTo());
    assert.deepEqual([one, await read()], [2, 2]);
  });
});

test('#426: the rollback of the days of leave stops once any were set, ones taken back since too', async () => {
  await withWorkspace(async (db) => {
    for (const file of newerThan(LEAVE_DAYS)) await rollBack(db, file);
    const store = new DbCards(db, COPY_WORKSPACE);
    await store.change({ id: 'dev-1', seen: 0 }, changedTo({ leave: { days: 24 } }));
    const message = 'person_cards holds days of leave somebody set; keep this migration while any were';
    await assert.rejects(rollBack(db, LEAVE_DAYS), { message });
    await store.change({ id: 'dev-1', seen: 1 }, changedTo({ leave: null }));
    await assert.rejects(rollBack(db, LEAVE_DAYS), { message });
  });
}, 120_000);

test('#425: the rollback of the countries stops once any was set, one taken back since too', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCards(db, COPY_WORKSPACE);
    await store.change({ id: 'dev-1', seen: 0 }, changedTo({ countries: [makeCountry()] }));
    for (const file of newerThan(PUBLIC_HOLIDAYS)) await rollBack(db, file);
    const message = 'person_cards holds a country somebody set; keep this migration while any was';
    await assert.rejects(rollBack(db, PUBLIC_HOLIDAYS), { message });
    for (const file of newerThan(PUBLIC_HOLIDAYS).reverse()) await runFile(db, join(MIGRATIONS, file));
    await store.change({ id: 'dev-1', seen: 1 }, changedTo({ countries: [] }));
    for (const file of newerThan(PUBLIC_HOLIDAYS)) await rollBack(db, file);
    await assert.rejects(rollBack(db, PUBLIC_HOLIDAYS), { message });
  });
}, 120_000);

test('#424: the rollback of the weeks stops once any was set, then a card is as it was without them', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCards(db, COPY_WORKSPACE);
    await store.change({ id: 'dev-1', seen: 0 }, changedTo({ weeks: [makeWeek()] }));
    await store.change({ id: 'dev-1', seen: 1 }, changedTo({ weeks: [] }));
    for (const file of newerThan(PERSON_WEEKS)) await rollBack(db, file);
    const message = 'person_cards holds a working week somebody set; keep this migration while any was';
    await assert.rejects(rollBack(db, PERSON_WEEKS), { message });
    await sql`delete from person_cards`.execute(db);
    await rollBack(db, PERSON_WEEKS);
    const { rows } = await sql<{ left: string }>`select count(*)::text as left from information_schema.columns
      where table_name = 'person_cards' and column_name = 'weeks'`.execute(db);
    assert.deepEqual(rows, [{ left: '0' }]);
  });
}, 120_000);

test('the rollback stops while any card or note is kept, then drops the three tables', async () => {
  await withWorkspace(async (db) => {
    await new DbCards(db, COPY_WORKSPACE).change({ id: 'dev-1', seen: 0 }, changedTo());
    for (const file of newerThan(PERSON_CARDS)) await rollBack(db, file);
    const kept = (what: string) => ({ message: `${what}; keep this migration while any exists` });
    await assert.rejects(rollBack(db, PERSON_CARDS), kept("person_cards holds somebody's card"));
    await sql`delete from person_cards`.execute(db);
    await sql`insert into person_notes (workspace_id, author, person, note, written_at)
      select id, 'x', 'dev-1', 'x', '2026-12-03T14:05' from workspaces`.execute(db);
    await assert.rejects(rollBack(db, PERSON_CARDS), kept("person_notes holds somebody's note"));
    await sql`delete from person_notes`.execute(db);
    await rollBack(db, PERSON_CARDS);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.person_cards') is null
      and to_regclass('public.person_card_log') is null and to_regclass('public.person_notes') is null as gone`.execute(
      db,
    );
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);
