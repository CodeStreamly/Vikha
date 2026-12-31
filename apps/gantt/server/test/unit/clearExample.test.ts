// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deleting the example a workspace started from: everything the example brought goes, with the changes people made to
 * it; the workspace, its owner, its settings and everything people added themselves stay; only its owner may, and only
 * while it holds the example.
 *
 * @remarks
 * The copy runs over memory, its demo made on 2026-12-03 in Pat's seat; what the database deletes for the same rows is
 * `test/integration/exampleRows.test.ts`.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { exampleCleared } from '../../src/domain/example.ts';
import { startingFinance } from '../../src/domain/importing.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeStoredRent } from '../otherCosts.ts';
import { importedDoc, makeFee, storedPayment } from '../support.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** The copy whose first workspace is the example, Pat its owner, caught up to 2026-12-04. */
async function withExample(): Promise<MemoryCopy> {
  const memory = await openCopy();
  await memory.copy.welcome(makeNewcomer());
  await memory.copy.parts().plans.last();
  return memory;
}

/** The copy as {@link withExample}, with Pat's own payment, procurement and invited member added beside the example. */
async function withOwnRecords(): Promise<MemoryCopy> {
  const memory = await withExample();
  const { copy, payments, members } = memory;
  const own = { ...storedPayment('PL-1', importedDoc()), id: 'OWN-1' };
  await payments.load({ ...importedDoc(), payments: [own] }, '2026-12-04T10:00');
  const change = { action: 'cost.add', by: 'pm-1', comment: 'Ours', summary: 'Added a fee' } as const;
  await copy.parts().costs.save(makeFee({ title: 'Our own fee' }), change, OWNERS_RIGHTS);
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member' });
  await new TeamAccess(copy, members).change(makeEmail('pat'), omar, 'Joined us');
  return memory;
}

/** What the plan holds now: how many tasks, its payments on the chart and off it by id, its procurements by title. */
async function planOf({ copy }: MemoryCopy): Promise<unknown[]> {
  const { plan } = await copy.parts().plans.last();
  const ids = [...(plan.payments ?? []), ...(plan.unplaced ?? [])].map((one) => one.id);
  return [plan.items.length, ids, plan.costs?.map((one) => one.title)];
}

test('AC5: its owner deletes the example: its tasks, payments, planning rates, procurements and members go', async () => {
  const memory = await withExample();
  await memory.copy.clearExample(makeEmail('Pat'));
  const id = memory.store.kept?.id ?? '';
  assert.deepEqual(
    [await planOf(memory), await memory.payments.finance(), await memory.members.kept(id)],
    [[0, [], []], null, []],
  );
});

test('AC5: the workspace, its name, address, owner and settings stay, its owner alone on the team, with no time off', async () => {
  const memory = await withExample();
  const before = memory.store.kept;
  const cleared = await memory.copy.clearExample(makeEmail('pat'));
  const { tracker, timeOff, problems } = before?.settings ?? {};
  assert.deepEqual(cleared, {
    ...before,
    settings: {
      ...{ tracker, timeOff, problems, origin: 'made', owner: 'pat@acme.example' },
      team: {
        ...before?.settings.team,
        person: [{ ...before?.settings.team?.person?.find((person) => person.account === 'pm-1'), away: [] }],
      },
    },
  });
  assert.deepEqual([memory.store.kept, memory.copy.held()], [cleared, cleared]);
});

test('AC5: a payment, a procurement and a member a person added themselves stay as they were', async () => {
  const memory = await withOwnRecords();
  await memory.copy.clearExample(makeEmail('pat'));
  const members = await memory.members.kept(memory.store.kept?.id ?? '');
  assert.deepEqual(
    [await planOf(memory), members.map((member) => member.email), (await memory.payments.finance()) === null],
    [[0, ['OWN-1'], ['Our own fee']], ['omar@acme.example'], false],
  );
});

test('#791 AC2: the rate taken for a cost that stays is kept as it was, and those of the example go', async () => {
  const memory = await withExample();
  const { payments, costs } = memory;
  const from = { name: 'National Bank of Ukraine', day: '2026-12-03' };
  const rates = { USD: 1, PLN: 0.25, CZK: 0.04 };
  await payments.keepRates({ ...startingFinance(null), rates, rateSources: { PLN: from, CZK: from } });
  costs.stored.set('CO-900', makeStoredRent({ id: 'CO-900', amount: { minor: 150_000, currency: 'PLN' } }));
  await memory.copy.clearExample(makeEmail('pat'));
  assert.deepEqual(await payments.finance(), {
    ...{ reporting: 'USD', paidShare: 0.95, since: null },
    ...{ rates: { USD: 1, PLN: 0.25 }, rateSources: { PLN: from } },
  });
});

test('AC5: a procurement of the example a person changed goes with it, and the history says so', async () => {
  const memory = await withExample();
  const { costs } = memory.copy.parts();
  const [tool] = (await memory.copy.parts().plans.last()).plan.costs ?? [];
  assert.ok(tool !== undefined);
  const change = { action: 'cost.edit', by: 'pm-1', comment: 'Bigger plan', summary: '15 to 20 USD' } as const;
  await costs.save({ ...tool, amount: 20 }, change, OWNERS_RIGHTS);
  await memory.copy.clearExample(makeEmail('Pat'));
  const { by, comment, summary } = memory.store.log.at(-1) ?? {};
  assert.deepEqual(
    [await planOf(memory), by, comment, summary],
    [
      [0, [], []],
      'pat@acme.example',
      '',
      'Deleted the example the workspace started from, with the changes made to it',
    ],
  );
});

test('AC5: the days a failed catch-up put in go too, and the workspace is never caught up again', async () => {
  const memory = await withExample();
  memory.calendar.demo = '2027-02-01';
  await memory.copy.clearExample(makeEmail('pat'));
  await memory.copy.parts().plans.last();
  assert.deepEqual(
    [memory.studio.spans.at(-1), memory.store.kept?.settings.caughtUpTo, await planOf(memory)],
    [{ after: null, upTo: '2027-02-01' }, undefined, [0, [], []]],
  );
});

test('AC5: a procurement the example got when it was caught up to a later day goes too', async () => {
  const memory = await withExample();
  memory.calendar.demo = '2027-02-01';
  await memory.copy.caughtUp();
  const caught = (await memory.copy.parts().plans.last()).plan.costs?.map((one) => one.title);
  await memory.copy.clearExample(makeEmail('pat'));
  assert.deepEqual([caught?.includes('Website hosting'), await planOf(memory)], [true, [0, [], []]]);
});

test('AC5: a day the example was caught up to that is later than today still counts', async () => {
  const memory = await withExample();
  memory.calendar.demo = '2026-12-03';
  await memory.copy.clearExample(makeEmail('pat'));
  assert.deepEqual(memory.studio.spans.at(-1), { after: null, upTo: '2026-12-04' });
});

test('AC5: anyone but its owner is refused, and everything stays', async () => {
  const memory = await withExample();
  const before = await planOf(memory);
  await assert.rejects(memory.copy.clearExample(makeEmail('dana')), {
    name: 'NotOwnerError',
    message: "Only the workspace's owner may delete its example",
  });
  assert.deepEqual([await planOf(memory), memory.store.kept?.settings.origin], [before, 'demo']);
});

test('AC5: a workspace that holds no example is refused, and so is a second time', async () => {
  const refusal = { name: 'RefusedError', message: 'This workspace holds no example' };
  const kept = await openKeptCopy();
  await kept.copy.enter(makeEmail('dana'));
  await assert.rejects(kept.copy.clearExample(makeEmail('dana')), refusal);
  const memory = await withExample();
  await memory.copy.clearExample(makeEmail('pat'));
  await assert.rejects(memory.copy.clearExample(makeEmail('pat')), refusal);
});

test('AC5: who said they are one of the example’s people is forgotten with those people', async () => {
  const memory = await withExample();
  const matched = { [makeEmail('pat')]: 'dev-1' };
  await memory.copy.edit((held) => ({ ...held, settings: { ...held.settings, matches: matched } }), {
    by: makeEmail('pat'),
    comment: '',
    summary: 'Matched',
  });
  const cleared = await memory.copy.clearExample(makeEmail('pat'));
  assert.equal(Object.hasOwn(cleared.settings, 'matches'), false);
});

test('AC5: an example whose people were all taken off its team, or that has no team, ends with nobody on it', () => {
  const owner = makeEmail('pat');
  const teams = [{}, { team: { timezone: 'Europe/Kyiv' } }].map((team) => {
    const held = makeKeptWorkspace({ settings: makeWorkspaceSettings({ origin: 'demo', owner, ...team }) });
    return exampleCleared(owner)(held, {}).settings.team;
  });
  assert.deepEqual(teams, [{ person: [] }, { timezone: 'Europe/Kyiv', person: [] }]);
});

test('AC5: one of the example’s people with no address goes with it', () => {
  const owner = makeEmail('pat');
  const pat = { name: 'Pat Lee', account: 'pm-1', email: owner };
  const team = { person: [{ name: 'Omar', account: 'dev-9' }, pat] };
  const held = makeKeptWorkspace({ settings: makeWorkspaceSettings({ origin: 'demo', owner, team }) });
  assert.deepEqual(exampleCleared(owner)(held, {}).settings.team, { person: [{ ...pat, away: [] }] });
});
