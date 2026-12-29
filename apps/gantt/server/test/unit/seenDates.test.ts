// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The plan's own dates as a person sees them: the start of its history and the last change of its payments. */
import assert from 'node:assert/strict';
import type { DateChange, GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeLogEntry } from '../factories.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment, makeViewer } from '../planning.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** The owner's rights over these projects. */
function makeOwnerOf(projects: Access['projects']): Access {
  return { ...ROLE_TEMPLATES.owner, projects };
}

/** A move of a due day made on this day. */
function makeMove(at: string | null): DateChange {
  return { field: 'due', from: null, to: '2026-12-10', by: null, at };
}

/** The site's history from 3 Oct 2026 and its payment changed twice, the app's from September and later in December. */
function makeDatedPlan(): GanttPlan {
  const logged = (at: string) => makeLogEntry('receipt.add', { at });
  return makeEmptyPlan({
    projects: ['site', 'app', 'idle'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeMilestone({ history: [makeMove('2026-10-03'), makeMove(null), makeMove('2026-10-05')] }),
      makeMilestone({ key: 'AC-2', created: null }),
      makeMilestone({ key: 'AC-3', project: 'app', created: '2026-09-01' }),
      makeMilestone({ key: 'AC-4', project: 'app', created: '2026-08-01', invoice: true }),
    ],
    paymentsAsOf: '2026-12-03T12:00',
    payments: [
      makePlanPayment({ log: [logged('2026-12-02T10:00'), logged('2026-12-01T10:00')] }),
      makePlanPayment({ id: 'P-2' }),
      makePlanPayment({ id: 'P-3', project: 'app', log: [logged('2026-12-03T12:00')] }),
    ],
  });
}

/** Both dates of the plan as one with this access sees it. */
function datesFor(access: Access, plan = makeDatedPlan()): unknown[] {
  const seen = planSeen(plan, makeViewer(access));
  return [seen.historyStart, seen.paymentsAsOf];
}

test('the history starts with the first change or creation of a task seen, today when none is', () => {
  const [all, site, idle] = [makeOwnerOf('all'), makeOwnerOf(['site']), makeOwnerOf(['idle'])];
  assert.deepEqual(
    [all, ROLE_TEMPLATES.member, site, idle].map((access) => datesFor(access)[0]),
    ['2026-08-01', '2026-09-01', '2026-10-03', '2026-12-03'],
  );
});

test('the payments are as of the last change of one seen, of no time when none seen was changed', () => {
  const [all, site, idle] = [makeOwnerOf('all'), makeOwnerOf(['site']), makeOwnerOf(['idle'])];
  assert.deepEqual(
    [all, site, idle, ROLE_TEMPLATES.member].map((access) => datesFor(access)[1]),
    ['2026-12-03T12:00', '2026-12-02T10:00', undefined, undefined],
  );
  assert.equal('paymentsAsOf' in planSeen(makeDatedPlan(), makeViewer(idle)), false);
});

test('a plan of no payments yet, narrowed to the site, has no time of them', () => {
  const plan = makeDatedPlan();
  delete plan.payments;
  delete plan.paymentsAsOf;
  assert.deepEqual(datesFor(makeOwnerOf(['site']), plan), ['2026-10-03', undefined]);
});
