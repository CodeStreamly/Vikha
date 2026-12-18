// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo caught up at its edges: two receipts of one day, members the owner set by hand, a catch-up that makes no
 * project known, a plan read while the demo is made, and a catch-up waiting while the demo is deleted and made again.
 *
 * @remarks
 * The copy runs over memory, its demo's today moved by the test (`test/copying.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { workspaceMember, type ProjectsSeen } from '@vikha/domain';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { makeNewcomer, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';

/**
 * Lee's access after the owner set Lee's projects by hand on the demo's first day and it was caught up a month on,
 * the website known to the studio from the day given.
 */
async function leeCaughtUp(projects: ProjectsSeen | undefined, websiteFrom = '2027-01-04'): Promise<unknown[]> {
  const memory = await openCopy();
  memory.studio.websiteFrom = websiteFrom;
  await memory.copy.welcome(makeNewcomer());
  const team = new TeamAccess(memory.copy, memory.members);
  const lee = workspaceMember({ email: makeEmail('lee'), person: 'dev-2', role: 'member' });
  await team.change(makeEmail('pat'), { ...lee, access: { projects } }, 'By hand');
  memory.calendar.demo = '2027-02-01';
  await memory.copy.parts().plans.last();
  const changes = memory.members.changes.filter((change) => change.member.email === makeEmail('lee'));
  return changes.map(({ member, note }) => [member.access.projects, note]);
}

test('two amounts received on one payment on one day are both put in', async () => {
  const memory = await openCopy();
  await memory.copy.welcome(makeNewcomer());
  memory.studio.secondPart = 20;
  memory.calendar.demo = '2027-02-01';
  const { plan } = await memory.copy.parts().plans.last();
  const received = plan.payments?.find((one) => one.id === 'PL-5')?.received;
  assert.deepEqual(
    received?.map(({ date, amount }) => [date, amount]),
    [
      ['2026-03-20', 100],
      ['2026-12-03', 40],
      ['2027-01-04', 30],
      ['2027-01-04', 20],
    ],
  );
});

test('a member the owner lets see every project still sees every project after a catch-up', async () => {
  assert.deepEqual(await leeCaughtUp('all'), [
    [[], 'Set up with the demo'],
    ['all', 'By hand'],
  ]);
});

test('a member already given a project that becomes known is not given it twice', async () => {
  assert.deepEqual(await leeCaughtUp(['acmewebsite']), [
    [[], 'Set up with the demo'],
    [['acmewebsite'], 'By hand'],
  ]);
});

test('a project the owner took from a member is not given back by a catch-up, since it was known before', async () => {
  assert.deepEqual(await leeCaughtUp([], '2026-12-01'), [
    [['acmewebsite'], 'Set up with the demo'],
    [[], 'By hand'],
  ]);
});

test('a member the owner left on the projects of their role is left so after a catch-up', async () => {
  assert.deepEqual(await leeCaughtUp(undefined), [
    [[], 'Set up with the demo'],
    [undefined, 'By hand'],
  ]);
});

/** A copy with a demo made on 2026-12-03, its today moved to 2027-02-01, and the parts it served before. */
async function demoReadLater(): Promise<{
  readonly memory: Awaited<ReturnType<typeof openCopy>>;
  readonly before: ReturnType<Awaited<ReturnType<typeof openCopy>>['copy']['parts']>;
}> {
  const memory = await openCopy();
  await memory.copy.welcome(makeNewcomer());
  memory.calendar.demo = '2027-02-01';
  return { memory, before: memory.copy.parts() };
}

test('a catch-up that waits while the demo is deleted leaves the empty copy as it is', async () => {
  const { memory, before } = await demoReadLater();
  await Promise.all([memory.copy.remove({ by: 'copy key', name: 'Demo' }), before.plans.last()]);
  assert.deepEqual([memory.studio.spans, memory.copy.isEmpty()], [[{ after: null, upTo: '2026-12-03' }], true]);
});

test('a catch-up that makes no project known changes no member', async () => {
  const memory = await openCopy();
  await memory.copy.welcome(makeNewcomer());
  memory.calendar.demo = '2027-02-01';
  await memory.copy.parts().plans.last();
  assert.deepEqual(
    memory.members.changes.map(({ member, note }) => [member.email, note]),
    [
      [makeEmail('dana'), 'Set up with the demo'],
      [makeEmail('lee'), 'Set up with the demo'],
    ],
  );
});

test('whoever reads the plan as the demo is made or deleted gets it, without waiting on the change that makes it', async () => {
  const memory = await openCopy();
  const days: string[] = [];
  memory.copy.watch(async (parts) => {
    days.push((await parts.plans.last()).plan.today);
  });
  await memory.copy.welcome(makeNewcomer());
  await memory.copy.remove({ by: 'copy key', name: 'Demo' });
  assert.deepEqual(days, ['2026-12-04', '2026-12-03']);
});

test('a catch-up that waits while the demo is deleted and made again catches up the new demo, from the day it was made', async () => {
  const { memory, before } = await demoReadLater();
  const removed = memory.copy.remove({ by: 'copy key', name: 'Demo' });
  const made = memory.copy.welcome(makeNewcomer());
  await Promise.all([removed, made, before.plans.last()]);
  assert.deepEqual(memory.studio.spans, [
    { after: null, upTo: '2026-12-03' },
    { after: null, upTo: '2026-12-03' },
    { after: '2026-12-03', upTo: '2027-02-01' },
  ]);
});
