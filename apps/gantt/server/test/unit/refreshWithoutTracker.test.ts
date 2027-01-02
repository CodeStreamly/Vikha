// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A refresh where no tracker is connected: there are no tasks to pull, and the team's calendar is read all the
 * same, so what was put into it since comes in.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import type { CalendarSources } from '../../src/application/calendarReading.ts';
import { NotConnectedError } from '../../src/application/ports.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { Team } from '../../src/domain/team.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { makeCalendarSources, makeCalendarTeam, MemoryCalendar } from '../calendars.ts';
import { makeTimeOff } from '../factories.ts';
import { CLOCK, MemoryPayments } from '../support.ts';
import { MemoryTimeOff } from '../timeOff.ts';

/** What a pull of the tasks came to where a tracker is connected and does not answer. */
const AWAY = new Error('The tracker is away');

/** A plan over this calendar (null: none), read once; how often its team was read since is counted. */
async function readOnce(calendar: CalendarSources | null, { isConnected = false } = {}) {
  const team = { read: vi.fn<() => Promise<Team>>(() => Promise.resolve(makeCalendarTeam())) };
  const tasks = new NoCredentials(new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-plan-'))));
  if (isConnected) tasks.pull = () => Promise.reject(AWAY);
  const kept = { payments: new MemoryPayments(), calendar, reporter: { report: () => undefined } };
  const plans = new PlanService({ tasks, team, clock: CLOCK, ...kept });
  await plans.last();
  team.read.mockClear();
  return { plans, team };
}

test('a day off put into the calendar comes in at a refresh, which still says that no tracker is connected', async () => {
  const [calendar, timeOff] = [new MemoryCalendar(), new MemoryTimeOff()];
  const { plans } = await readOnce(makeCalendarSources(calendar, timeOff));
  calendar.holds = [makeTimeOff()];
  await assert.rejects(plans.refresh(), NotConnectedError);
  const [taken] = await timeOff.all();
  assert.deepEqual([taken?.person, taken?.from, taken?.to], ['dev-1', '2026-12-02', '2026-12-02']);
});

test('with no calendar either, a refresh has nothing to read, and the plan is not drawn again', async () => {
  const { plans, team } = await readOnce(null);
  await assert.rejects(plans.refresh(), NotConnectedError);
  assert.equal(team.read.mock.calls.length, 0);
});

test('a tracker that is connected and does not answer leaves the calendar for the next refresh', async () => {
  const [calendar, timeOff] = [new MemoryCalendar(), new MemoryTimeOff()];
  const { plans } = await readOnce(makeCalendarSources(calendar, timeOff), { isConnected: true });
  calendar.holds = [makeTimeOff()];
  await assert.rejects(plans.refresh(), AWAY);
  assert.deepEqual(await timeOff.all(), []);
});
