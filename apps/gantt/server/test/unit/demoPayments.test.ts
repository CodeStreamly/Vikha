// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The payments the invented studio has not settled yet (#564): added when the demo is made, through the use case the
 * page calls, and gone with the example.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { projectsUntil } from '../../src/infrastructure/demo/projects.ts';
import { workOn } from '../../src/infrastructure/demo/work.ts';
import { makeNewcomer, openExample, type MemoryCopy } from '../copying.ts';
import { makePaymentSent, standingChange } from '../openPayments.ts';

/** The titles of the payments added on the page that the plan holds. */
async function addedIn({ copy }: MemoryCopy): Promise<string[]> {
  const { plan } = await copy.parts().plans.last();
  return (plan.payments ?? []).filter(({ id }) => id.startsWith('added-')).map(({ title }) => title);
}

test('a payment not settled is added on its project as the PM, and says that it came with the demo', async () => {
  const question = { on: 'the board decides' };
  const memory = await openExample({ open: [makePaymentSent({ project: 'Acme — Website', question })] });
  const { plan } = await memory.copy.parts().plans.last();
  const added = plan.payments?.find(({ id }) => id.startsWith('added-'));
  assert.deepEqual(
    [added?.project, added?.question?.on, added?.log?.map(({ by, action, comment }) => [by, action, comment])],
    ['acmewebsite', 'the board decides', [['pm-1', 'payment.add', 'Set up with the demo']]],
  );
});

test('a payment of a project the plan has not is refused, and no demo is made without it', async () => {
  await assert.rejects(openExample({ open: [makePaymentSent({ project: 'Nowhere' })] }), {
    message: 'the plan has no such project',
  });
});

test('the example’s payment goes with it, and one a person added stays', async () => {
  const memory = await openExample({ open: [makePaymentSent({ project: 'Acme — Website', title: 'Of the demo' })] });
  const change = standingChange('payment.add', { comment: 'Ours' });
  const { money } = memory.copy.parts();
  await money.add(makePaymentSent({ title: 'Our own' }), { rights: OWNERS_RIGHTS, change });
  const before = await addedIn(memory);
  await memory.copy.clearExample(makeNewcomer().email);
  const left = [...memory.payments.stored.values()].map(({ title }) => title);
  assert.deepEqual([before, left], [['Of the demo', 'Our own'], ['Our own']]);
});

test('the studio waits for one amount the client works out, and one payment depends on the client’s budget', () => {
  const [waits, asked, ...others] = STUDIO.unsettled('2026-12-18');
  const project = projectsUntil('2026-12-18').at(-1);
  assert.deepEqual(
    [waits, others],
    [
      {
        ...{ project: project?.name, title: 'Changes asked for during the work', currency: project?.currency },
        ...{ amount: null, amountWhy: 'client', awaitedSince: '2026-12-09', dueByContract: '2027-02-01' },
      },
      [],
    ],
  );
  assert.deepEqual(
    [asked?.project, asked?.amount, asked?.question],
    [project?.name, 1200, { on: 'the client’s budget for the next year' }],
  );
  const isOfTracker = workOn('2026-12-18').some((task) => task.project === project?.name);
  assert.deepEqual([(asked?.dueByContract ?? '') > (project?.end ?? ''), isOfTracker], [true, true]);
});
