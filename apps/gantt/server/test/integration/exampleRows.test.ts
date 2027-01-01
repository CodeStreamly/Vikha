// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The example's rows deleted on a real PostgreSQL, in the transaction that keeps the workspace without it: its
 * payments with all they hold, its procurements with their history (deleted ones too), its members and its planning
 * rates, what it decided about its problems, the time off its people asked for, their cards, what its members chose to
 * be known by, its own project; a person's own rows, and another workspace's, stay.
 */
import assert from 'node:assert/strict';
import { seesProjectByRoles, workspaceMember, type CostAction } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import { startingFinance } from '../../src/domain/importing.ts';
import { movedTimeOff } from '../../src/domain/keepingTimeOff.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbDecisions } from '../../src/infrastructure/database/decisions.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProfiles } from '../../src/infrastructure/database/profiles.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { seatOf } from '../memoryMembers.ts';
import { makeCardFields, makeCardStep } from '../cards.ts';
import { makeDecisionChange } from '../decisions.ts';
import { makeEmail, makeLogEntry, makeReceipt, makeStoredFee, makeStoredTool } from '../factories.ts';
import { makeUnpaid } from '../openPayments.ts';
import { makeStoredRent } from '../otherCosts.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { spaceWith } from '../rights.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { makeDeciding, makeKeptTimeOff, makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { makeWorkspaceChanging, makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { queriesOf, twoWorkspaces, withMigrated } from './databases.ts';

/** A step of a procurement's history by the PM's seat with this comment. */
const step = (action: CostAction, comment: string): ReturnType<typeof makeLogEntry<CostAction>> =>
  makeLogEntry(action, { by: 'acct-pm', comment });

/** The change that keeps the workspace without the example, which leaves with these payments. */
function makeLeaving(payments: readonly string[]): WorkspaceEntry {
  const recorded = { by: 'acct-pm', reason: '^Set up$' };
  const gone = { payments, members: [makeEmail('nadia')], recorded };
  return { by: makeEmail(), comment: '', summary: 'Deleted the example', gone };
}

/** A check switched off, a problem said not to be one and a task marked, by the PM's seat for this reason. */
async function decide(db: Kysely<Database>, id: string, comment: string): Promise<void> {
  const [store, by] = [new DbDecisions(db, scopeFor(id)), 'acct-pm'];
  const at = '2026-12-03T14:05';
  const about = { project: null, rule: 'overdue' };
  await store.keepCheck({ ...about, entry: { ...makeDecisionChange('check.off' as const, { by, comment }), at } });
  const dismissing = { ...makeDecisionChange('problem.dismiss' as const, { by, comment }), at };
  await store.keepProblem({ ...about, id: 'overdue:AC-1', facts: '', entry: dismissing });
  const marking = { ...makeDecisionChange('item.mark' as const, { by, comment }), at };
  await store.keepMark({ item: comment, mark: 'shared', isOn: true, entry: marking });
}

/** Dana's leave asked for with this comment, then approved by Pat with another. */
async function askLeave(db: Kysely<Database>, id: string, comment: string): Promise<void> {
  const store = new DbTimeOff(db, scopeFor(id));
  const step = { ...makeTimeOffChange('timeOff.ask', { comment }), at: '2026-12-03T14:05' };
  const asked = await store.add({ off: makeKeptTimeOff({ note: comment }), step });
  const approving = makeDeciding('timeOff.approve');
  await store.move({ id: asked.id, seen: 1 }, (held) => movedTimeOff(held, makeSentTimeOff(), approving));
}

/** This person's card filled in with this comment, then changed with another. */
async function fillCard(db: Kysely<Database>, id: string, { person, comment }: Filled): Promise<void> {
  const store = new DbCards(db, scopeFor(id));
  const card = makeCardFields();
  await store.change({ id: person, seen: 0 }, () => ({ card, step: makeCardStep({ comment }) }));
  await store.change({ id: person, seen: 1 }, () => ({ card, step: makeCardStep({ comment: 'Later' }) }));
}

/** Whose card is filled in, and why. */
interface Filled {
  readonly person: string;
  readonly comment: string;
}

/** The example's rows in the workspace: the fixtures' payments, money received, a tool, one deleted, a member. */
async function plantExample(db: Kysely<Database>, id: string): Promise<void> {
  const [payments, costs] = [new DbPayments(db, scopeFor(id)), new DbCosts(db, scopeFor(id))];
  await payments.load(importedDoc(), '2026-12-01T10:00');
  await payments.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], makeLogEntry('receipt.add', { comment: 'x' }));
  await costs.keep(makeStoredTool({ id: 'CO-101' }), step('cost.add', 'Set up'), 0);
  await costs.keep(makeStoredTool({ id: 'CO-102' }), step('cost.add', 'Set up'), 0);
  await costs.remove({ id: 'CO-102', seen: 1 }, step('cost.delete', 'Not needed'));
  const member = workspaceMember({ email: makeEmail('nadia'), person: 'acct-nadia', role: 'manager' });
  await new DbMembers(db, assert.fail).change(id, seatOf({ member, by: makeEmail(), note: 'Set up' }));
  await new DbProfiles(db, scopeFor(id)).keep(makeEmail('nadia'), { name: 'Nadia K' });
  await decide(db, id, 'Set up');
  await askLeave(db, id, 'Set up');
  await fillCard(db, id, { person: 'acct-nadia', comment: 'Set up' });
  await new DbProjects(db, scopeFor(id)).add(() => ({ project: makeHarbor(), step: makeMade('Set up') }), null);
}

/** A person's own rows beside them: a payment, a fee paid for it and for one of the example's, a member. */
async function plantOwn(db: Kysely<Database>, id: string): Promise<void> {
  const imported = importedDoc();
  const own = { ...storedPayment('PL-1', imported), id: 'OWN-1', received: [] };
  await new DbPayments(db, scopeFor(id)).load({ ...imported, payments: [own] }, '2026-12-01T10:00');
  const fee = makeStoredFee({ id: 'CO-103', payments: ['PL-1', 'OWN-1'] });
  await new DbCosts(db, scopeFor(id)).keep(fee, step('cost.add', 'Ours'), 0);
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member' });
  await new DbMembers(db, assert.fail).change(id, seatOf({ member, by: makeEmail(), note: '' }));
  await new DbProfiles(db, scopeFor(id)).keep(makeEmail('omar'), { name: 'Omar H' });
  await decide(db, id, 'Ours');
  await askLeave(db, id, 'Ours');
  await fillCard(db, id, { person: 'dev-1', comment: 'Ours' });
  const pier = makeHarbor({ id: 'pier', name: 'Pier' });
  await new DbProjects(db, scopeFor(id)).add(() => ({ project: pier, step: makeMade('Ours') }), null);
}

/** What the workspace holds: its payments, its procurements' ids ever given, its fees' payments, members and rates. */
async function heldIn(db: Kysely<Database>, id: string): Promise<unknown[]> {
  const [payments, costs] = [new DbPayments(db, scopeFor(id)), new DbCosts(db, scopeFor(id))];
  return [
    (await payments.all()).map((payment) => payment.id).sort(),
    await costs.ids(),
    (await costs.all()).flatMap((cost) => cost.payments ?? []),
    (await new DbMembers(db, assert.fail).kept(id)).map((member) => member.email),
    (await payments.finance()) === null,
  ];
}

/** The workspace with this id kept without the example, which leaves with these payments. */
async function clear(db: Kysely<Database>, id: string, payments: readonly string[]): Promise<void> {
  const store = new DbWorkspaces(db, new Sealer(makeKey()));
  await store.change(id, makeWorkspaceChanging(makeWorkspaceDraft(), makeLeaving(payments)));
}

/** The ids of the fixtures' payments. */
const PAYMENTS = ['PL-1', 'PL-2', 'PL-3', 'PL-5'];

/** What this reads of Acme once its example went, a person's own rows beside it. */
function leftInAcme<T>(read: (db: Kysely<Database>, acme: string) => Promise<T>): Promise<T> {
  return withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    await plantOwn(db, acme);
    await clear(db, acme, PAYMENTS);
    return read(db, acme);
  });
}

test("AC5: the example's rows go and the person's own stay, their fee no longer naming a payment that went", async () => {
  const left = await leftInAcme(async (db, acme) => {
    const { rows } = await sql<{ left: string }>`SELECT concat_ws(',', (SELECT count(*) FROM receipts),
      (SELECT count(*) FROM payment_log), (SELECT count(*) FROM workspace_log)) AS left`.execute(db);
    return [await heldIn(db, acme), rows[0]?.left];
  });
  assert.deepEqual(left, [[['OWN-1'], ['CO-103'], ['OWN-1'], ['omar@acme.example'], false], '0,0,1']);
});

test('#564: a payment the example added on the page goes with its history, and one a person added the same way stays', async () => {
  const left = await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbPayments(db, scopeFor(acme)), new DbPayments(db, scopeFor(lumen))];
    const added = {
      ...makeUnpaid(),
      log: [makeLogEntry('payment.add', { by: 'acct-pm', comment: 'Set up' })],
    } as const;
    const own = { ...added, log: [makeLogEntry('payment.add', { by: 'acct-pm', comment: 'Ours' })] } as const;
    const starting = startingFinance('2026-12-01T10:00');
    await ours.add(added, starting);
    const [kept, other] = [await ours.add(own, starting), await theirs.add(added, starting)];
    await clear(db, acme, []);
    assert.deepEqual([await ours.all(), await theirs.all()], [[kept], [other]]);
    return ours.finance();
  });
  assert.notEqual(left, null);
});

test('AC5: what the example decided about its problems goes, and what a person decided stays', async () => {
  const { checks, dismissed, marks } = await leftInAcme((db, acme) => new DbDecisions(db, scopeFor(acme)).all());
  const reasons = [...checks, ...dismissed].map(({ comment }) => comment);
  assert.deepEqual([reasons, marks], [['Ours', 'Ours'], [{ item: 'Ours', mark: 'shared', isOn: true }]]);
});

test('AC5: the time off the example’s people asked for goes with its history, and a person’s own stays', async () => {
  const [left, steps] = await leftInAcme(async (db, acme) => {
    const { rows } = await sql<{ steps: string }>`SELECT count(*)::text AS steps FROM time_off_log`.execute(db);
    return [await new DbTimeOff(db, scopeFor(acme)).all(), rows] as const;
  });
  assert.deepEqual([left.map(({ note }) => note), steps], [['Ours'], [{ steps: '2' }]]);
});

test('#12: the cards the example filled in go with their history, changed since too, and a person’s own stays', async () => {
  const left = await leftInAcme((db, acme) => new DbCards(db, scopeFor(acme)).all());
  assert.deepEqual(
    left.map(({ person, log }) => [person, log.map(({ comment }) => comment)]),
    [['dev-1', ['Ours', 'Later']]],
  );
});

test('AC5: what the example’s member chose to be known by goes with them, and a person’s own choice stays', async () => {
  const left = await leftInAcme((db, acme) => new DbProfiles(db, scopeFor(acme)).all());
  assert.deepEqual(
    left.map(({ email }) => email),
    [makeEmail('omar')],
  );
});

test('the project the example made in Vikha goes with its history, and one a person made stays', async () => {
  const left = await leftInAcme((db, acme) => new DbProjects(db, scopeFor(acme)).all());
  assert.deepEqual(
    left.map(({ id, log = [] }) => [id, log.map(({ comment }) => comment)]),
    [['pier', ['Ours']]],
  );
});

test('whoever was let into the example’s projects keeps only their own, and a later project of the same name is closed to them', async () => {
  const [access, still, later] = await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    await plantOwn(db, acme);
    const given = { projects: ['pier', 'harbor', 'lighthouse'] };
    const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member', access: given });
    await new DbMembers(db, assert.fail).change(acme, seatOf({ member, by: makeEmail(), note: '' }));
    await clear(db, acme, PAYMENTS);
    const store = new DbProjects(db, scopeFor(acme));
    const added = await store.add(() => ({ project: makeHarbor(), step: makeMade('Ours') }), null);
    const kept = await new DbMembers(db, assert.fail).kept(acme);
    return [
      kept.map((one) => one.access),
      kept.map((one) => seesProjectByRoles(spaceWith(['pier']), one, 'pier')),
      kept.map((one) => seesProjectByRoles(spaceWith([added.id]), one, added.id)),
    ];
  });
  assert.deepEqual([access, still, later], [[{ projects: ['pier'] }], [true], [false]]);
});

test('AC5: with no payment left the planning rates go too, and another workspace keeps every row', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await plantExample(db, acme);
    await plantExample(db, lumen);
    await clear(db, acme, PAYMENTS);
    assert.deepEqual(
      [await heldIn(db, acme), await heldIn(db, lumen)],
      [
        [[], [], [], [], true],
        [PAYMENTS, ['CO-101', 'CO-102'], [], ['nadia@acme.example'], false],
      ],
    );
  });
});

test('#791 AC2: with no payment left, the rate taken for a person’s own cost stays as it was, and the others go', async () => {
  const left = await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    const [payments, costs] = [new DbPayments(db, scopeFor(acme)), new DbCosts(db, scopeFor(acme))];
    const from = { name: 'National Bank of Ukraine', day: '2026-12-03' };
    const rates = { USD: 1, PLN: 0.25, CZK: 0.04 };
    await payments.keepRates({ ...startingFinance(null), rates, rateSources: { PLN: from, CZK: from } });
    const rent = makeStoredRent({ id: 'CO-104', amount: { minor: 150_000, currency: 'PLN' } });
    await costs.keep(rent, step('cost.add', 'Ours'), 0);
    await clear(db, acme, PAYMENTS);
    return payments.finance();
  });
  assert.deepEqual(left, {
    ...{ reporting: 'USD', paidShare: 0.95, since: null, rates: { USD: 1, PLN: 0.25 } },
    rateSources: { PLN: { name: 'National Bank of Ukraine', day: '2026-12-03' } },
  });
});

test('AC5: a change to the settings that leaves nothing behind deletes no row', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const entry = { by: makeEmail(), comment: '', summary: 'Renamed' };
    await store.change(acme, makeWorkspaceChanging(makeWorkspaceDraft(), entry));
    const held = await heldIn(db, acme);
    assert.deepEqual(held, [PAYMENTS, ['CO-101', 'CO-102'], [], ['nadia@acme.example'], false]);
  });
});

test('AC5: an example of one payment and one of three leave in the same number of queries', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    const one = await queriesOf(db, (counting) => clear(counting, acme, ['PL-1']));
    const rest = await queriesOf(db, (counting) => clear(counting, acme, PAYMENTS));
    assert.deepEqual([one, rest], [26, 26]);
  });
});
