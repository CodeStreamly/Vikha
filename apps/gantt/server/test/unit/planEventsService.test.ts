// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the plan through the use case: a follower without a mark starts now and is told nothing, one with a mark
 * is told what is new, and each hears only what their access lets them see of the plan (no money without the money
 * area, only their own projects).
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { planEventsOver, PlanEventsService } from '../../src/application/planEvents.ts';
import type { Clock } from '../../src/application/ports.ts';
import { openKeptCopy } from '../copying.ts';
import { makeLogEntry } from '../factories.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';

/** The team's clock: 3 Dec 2026, 20:15. */
const CLOCK: Clock = { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' };

/** The use case over this plan as last built. */
function makeService(plan: GanttPlan): PlanEventsService {
  return new PlanEventsService({ plans: { last: () => Promise.resolve({ plan, notes: [] }) }, clock: CLOCK });
}

/** A plan with a receipt on a payment and a milestone late since 2 Dec, both of the site. */
function makeFollowedPlan(): GanttPlan {
  const payments = [
    makePlanPayment({ received: [{ date: '2026-12-03', amount: 1000 }], log: [makeLogEntry('receipt.add')] }),
  ];
  return makeEmptyPlan({ payments, items: [makeMilestone({ due: '2026-12-01' })] });
}

/** The ids of the events of this kind told to one with this access from a mark of 1 Dec. */
async function told(name: 'payment.received' | 'milestone.late', access: Access): Promise<string[]> {
  const page = await makeService(makeFollowedPlan()).since(
    name,
    { day: '2026-12-01', heard: [] },
    { access, most: 100 },
  );
  return page.events.map((event) => event.id);
}

test('a follower without a mark starts now: told nothing, with the mark of one who heard it all', async () => {
  const page = await makeService(makeFollowedPlan()).since('payment.received', null, {
    access: ROLE_TEMPLATES.owner,
    most: 100,
  });
  assert.deepEqual(page, {
    events: [],
    mark: { day: '2026-12-03', heard: ['payment.received:P-1:0'] },
    hasMore: false,
  });
});

test('the money area hears of money received; one without it does not, though both hear of the late milestone', async () => {
  const { finance, member } = ROLE_TEMPLATES;
  assert.deepEqual(
    [
      await told('payment.received', finance),
      await told('payment.received', member),
      await told('milestone.late', member),
    ],
    [['payment.received:P-1:0'], [], ['milestone.late:AC-1:2026-12-01']],
  );
});

test('one limited to other projects hears nothing of the site', async () => {
  const elsewhere: Access = { ...ROLE_TEMPLATES.owner, projects: ['app'] };
  assert.deepEqual([await told('milestone.late', elsewhere), await told('payment.received', elsewhere)], [[], []]);
});

test('the events over a copy follow the plan and the day of the workspace it holds', async () => {
  const { copy } = await openKeptCopy();
  const page = await planEventsOver(copy).since('procurement.added', null, { access: ROLE_TEMPLATES.owner, most: 100 });
  assert.deepEqual([page.events, page.mark.day, page.hasMore], [[], '2026-12-04', false]);
});
