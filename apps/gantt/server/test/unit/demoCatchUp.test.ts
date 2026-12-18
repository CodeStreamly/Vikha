// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo caught up: read on a later day than it was caught up to, it gains the studio's days between.
 *
 * @remarks
 * Each part goes in through its use case and nothing held is changed or deleted; a team's own workspace is never
 * caught up. The copy runs over memory, its demo's today moved by the test.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { workspaceMember } from '@vikha/domain';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { makeNewcomer, openCopy, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';

/** The copy with a demo made on 2026-12-03 and read once on its next day, then moved to the day given. */
async function demoMovedTo(day: string): Promise<Awaited<ReturnType<typeof openCopy>>> {
  const memory = await openCopy();
  await memory.copy.welcome(makeNewcomer());
  await memory.copy.parts().plans.last();
  memory.calendar.demo = day;
  return memory;
}

test('a demo read a month later gains exactly the days between, through the use cases; nothing held is changed or deleted', async () => {
  const { copy, store } = await demoMovedTo('2027-02-01');
  const { plan } = await copy.parts().plans.last();
  const payment = plan.payments?.find((one) => one.id === 'PL-5');
  assert.deepEqual(
    [
      (plan.payments ?? []).map((one) => one.id),
      payment?.received.map(({ date, amount }) => [date, amount]),
      payment?.log?.map((entry) => entry.comment),
      (plan.costs ?? []).map((cost) => [cost.id, cost.title, cost.from, cost.log.map((entry) => entry.comment)]),
      [plan.today, store.kept?.settings.caughtUpTo, store.kept?.settings.madeOn],
    ],
    [
      ['PL-1', 'PL-2', 'PL-5'],
      [
        ['2026-03-20', 100],
        ['2026-12-03', 40],
        ['2027-01-04', 30],
      ],
      ['Set up with the demo', 'The demo moved on to 2027-02-01'],
      [
        ['CO-001', 'Design tool', '2026-12-03', ['Set up with the demo']],
        ['CO-002', 'Code hosting', '2026-12-03', ['Set up with the demo']],
        ['CO-003', 'Website hosting', '2027-01-04', ['The demo moved on to 2027-02-01']],
      ],
      ['2027-02-01', '2027-02-01', '2026-12-03'],
    ],
  );
});

test('a demo is caught up over each span once: made, the next day, then a month on, and not again that day', async () => {
  const { copy, studio } = await demoMovedTo('2027-02-01');
  await Promise.all([copy.parts().plans.last(), copy.parts().plans.refresh(), copy.parts().plans.last()]);
  await copy.parts().plans.last();
  assert.deepEqual(studio.spans, [
    { after: null, upTo: '2026-12-03' },
    { after: '2026-12-03', upTo: '2026-12-04' },
    { after: '2026-12-04', upTo: '2027-02-01' },
  ]);
  assert.deepEqual(studio.days, ['2026-12-03', '2026-12-04', '2027-02-01']);
});

test("a team's own workspace is never caught up, whatever day it is read on", async () => {
  const { copy, calendar, studio, store } = await openKeptCopy();
  calendar.demo = '2027-02-01';
  await copy.parts().plans.last();
  await assert.rejects(copy.parts().plans.refresh(), { message: 'No tracker account' });
  assert.deepEqual([studio.spans, store.kept?.settings.caughtUpTo], [[], undefined]);
});

/** What the demo's books hold after one more read: the money received on the hundred-dollar payment, and the procurements. */
async function booksAfterRead(copy: Awaited<ReturnType<typeof openCopy>>['copy']): Promise<unknown[]> {
  const { plan } = await copy.parts().plans.last();
  return [
    plan.payments?.find((one) => one.id === 'PL-5')?.received.map(({ date, amount }) => [date, amount]),
    (plan.costs ?? []).map((cost) => [cost.id, cost.title]),
  ];
}

/** The books a demo caught up to 2027-02-01 holds, each part once. */
const CAUGHT_UP = [
  [
    ['2026-03-20', 100],
    ['2026-12-03', 40],
    ['2027-01-04', 30],
  ],
  [
    ['CO-001', 'Design tool'],
    ['CO-002', 'Code hosting'],
    ['CO-003', 'Website hosting'],
  ],
];

test('a catch-up that fails on a receipt keeps its last day, and run again puts no receipt in twice', async () => {
  const { copy, studio, store } = await demoMovedTo('2027-02-01');
  studio.strayPayment = 'PL-404';
  await assert.rejects(copy.parts().plans.last(), { name: 'NotFoundError', message: 'PL-404' });
  const kept = store.kept?.settings.caughtUpTo;
  studio.strayPayment = null;
  const books = await booksAfterRead(copy);
  assert.deepEqual([kept, books, store.kept?.settings.caughtUpTo], ['2026-12-04', CAUGHT_UP, '2027-02-01']);
});

test('a catch-up that fails on a procurement, run again, puts in neither a receipt nor a procurement twice', async () => {
  const { copy, studio } = await demoMovedTo('2027-02-01');
  studio.strayOwner = 'nobody-9';
  await assert.rejects(copy.parts().plans.last(), { name: 'RefusedError' });
  studio.strayOwner = null;
  assert.deepEqual(await booksAfterRead(copy), CAUGHT_UP);
});

test("a member who sees chosen projects is given those that became known by the day caught up to, the owner's own choice kept", async () => {
  const memory = await openCopy();
  memory.studio.websiteFrom = '2027-01-04';
  await memory.copy.welcome(makeNewcomer());
  const team = new TeamAccess(memory.copy, memory.members);
  const lee = workspaceMember({ email: makeEmail('lee'), person: 'dev-2', role: 'member' });
  await team.change(makeEmail('pat'), { ...lee, access: { areas: { money: 'view' }, projects: [] } }, 'By hand');
  memory.calendar.demo = '2027-02-01';
  await memory.copy.parts().plans.last();
  const changes = memory.members.changes.filter((change) => change.member.email === makeEmail('lee'));
  assert.deepEqual(
    changes.map(({ member, note }) => [member.access, note]),
    [
      [{ projects: [] }, 'Set up with the demo'],
      [{ areas: { money: 'view' }, projects: [] }, 'By hand'],
      [{ areas: { money: 'view' }, projects: ['acmewebsite'] }, 'The demo moved on to 2027-02-01'],
    ],
  );
});
