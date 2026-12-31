// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the plan's service answers on a server that has drawn no plan yet, with a fake for every port: a record stays
 * where it was kept, and the team's calendar is left as it is, since nobody is known by name until the first drawing.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import { makeCalendarSources, MemoryCalendar } from '../calendars.ts';
import { makePlanSources } from '../moneyServices.ts';
import { MemoryPayments } from '../support.ts';
import { FIRST_ID, makeKeptTimeOff, MemoryTimeOff } from '../timeOff.ts';

test('before any plan is drawn a record stays under the project and the task it was kept under', () => {
  const plans = new PlanService(makePlanSources(new MemoryPayments()));
  const { project, key } = plans.calledNow();
  assert.deepEqual([project('site'), project(null), key('AC-1')], ['site', null, 'AC-1']);
});

/** The plan's service over a calendar Vikha writes into and this time off. */
function makeWriting(timeOff: MemoryTimeOff): { readonly plans: PlanService; readonly calendar: MemoryCalendar } {
  const calendar = new MemoryCalendar();
  const sources = makePlanSources(new MemoryPayments());
  return { plans: new PlanService({ ...sources, calendar: makeCalendarSources(calendar, timeOff) }), calendar };
}

test('time off approved before any plan is drawn waits for the first one to reach the calendar', async () => {
  const { plans, calendar } = makeWriting(new MemoryTimeOff(makeKeptTimeOff({ state: 'approved', by: 'pm-1' })));
  await plans.timeOffKept();
  const before = calendar.asked.length;
  await plans.last();
  await plans.timeOffKept();
  assert.deepEqual([before, calendar.asked.map(({ kind }) => kind)], [0, ['write']]);
});

test('time off approved once a plan is drawn reaches the calendar with no other drawing', async () => {
  const kept = new MemoryTimeOff();
  const { plans, calendar } = makeWriting(kept);
  await plans.last();
  kept.kept.set(FIRST_ID, makeKeptTimeOff({ state: 'approved', by: 'pm-1' }));
  await plans.timeOffKept();
  assert.deepEqual(
    calendar.asked.map(({ kind }) => kind),
    ['write'],
  );
});
