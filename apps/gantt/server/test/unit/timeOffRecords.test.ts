// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time off kept in Vikha put into the plan (#423): beside what the calendar and the team say, of the plan's people
 * alone, in the order of the days; and read again rather than twice.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, KeptTimeOff } from '@vikha/domain';
import { test } from 'vitest';
import { withRecords } from '../../src/application/planRecords.ts';
import { makeDayAway, makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { MemoryPayments } from '../support.ts';
import { makeKeptTimeOff, MemoryTimeOff } from '../timeOff.ts';

/** A plan with Dana and Pat, the calendar saying Pat is away on Tuesday 8 Dec 2026. */
function makeBuilt(): GanttPlan {
  const { people } = makePeopleAway(['dev-1', 'pm-1']);
  return makeEmptyPlan({ people, timeOff: [makeDayAway({ person: 'pm-1', from: '2026-12-08', to: '2026-12-08' })] });
}

/** The plan with this time off put in. */
async function withKept(built: GanttPlan, ...kept: readonly KeptTimeOff[]): Promise<GanttPlan> {
  const sources = { payments: new MemoryPayments(), timeOff: new MemoryTimeOff(...kept) };
  return (await withRecords(built, sources, (project) => project)).plan;
}

test('AC1: what is kept in Vikha is on the plan beside what the calendar says, by the day and the person', async () => {
  const [monday, tuesday] = [makeKeptTimeOff(), makeKeptTimeOff({ id: 'second', from: '2026-12-08' })];
  const { timeOff } = await withKept(makeBuilt(), tuesday, monday);
  assert.deepEqual(timeOff, [monday, tuesday, ...makeBuilt().timeOff]);
});

test('a person who is not on the plan has no time off there', async () => {
  const { timeOff } = await withKept(makeBuilt(), makeKeptTimeOff({ person: 'dev-9' }));
  assert.deepEqual(timeOff, makeBuilt().timeOff);
});

test('what an earlier reading put in is read again, not kept twice or kept on', async () => {
  const first = await withKept(makeBuilt(), makeKeptTimeOff(), makeKeptTimeOff({ id: 'second' }));
  const approved = makeKeptTimeOff({ state: 'approved' });
  assert.deepEqual((await withKept(first, approved)).timeOff, [approved, ...makeBuilt().timeOff]);
});
