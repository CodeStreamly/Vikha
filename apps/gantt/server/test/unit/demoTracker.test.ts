// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo's invented tracker: the studio's one timeline from 1 January 2026, laid out for the day it is read on.
 *
 * @remarks
 * It reaches six months ahead, its tasks done, under way, blocked or to do by that day, hours logged only before it, and
 * the rush before each holiday. The days are fixed (Friday 2026-12-18, and a year on); the names are Faker's, so the
 * tests assert the rules, never a name.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { addDays } from '../../src/domain/days.ts';
import { addMonths, monthStart, STUDIO_START } from '../../src/infrastructure/demo/calendar.ts';
import { timeOffUntil } from '../../src/infrastructure/demo/people.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { workOn } from '../../src/infrastructure/demo/work.ts';

const TODAY = '2026-12-18';
const A_YEAR_ON = '2027-12-17';

/** The months from January 2026 up to the one the day falls in, as `YYYY-MM`. */
function monthsTo(day: string): string[] {
  const months: string[] = [];
  for (let month = 0; monthStart(month) <= day; month += 1) months.push(monthStart(month).slice(0, 7));
  return months;
}

test('every month from January 2026 to a day a year on holds work under way and hours logged', () => {
  const work = workOn(A_YEAR_ON);
  const busy = new Set(work.flatMap((task) => task.logged.map((time) => time.date?.slice(0, 7))));
  const open = (month: string): boolean =>
    work.some((task) => (task.item.start ?? '') <= `${month}-31` && (task.item.due ?? '') >= `${month}-01`);
  const idle = monthsTo(A_YEAR_ON).filter((month) => !busy.has(month) || !open(month));
  assert.deepEqual([idle, monthsTo(A_YEAR_ON).length], [[], 24]);
});

test('the work reaches six months ahead: a project starts in the last two months before it, none after it', () => {
  const starts = workOn(TODAY)
    .filter((task) => task.item.type === 'epic' && task.item.key.endsWith('01'))
    .map((task) => task.item.start ?? '')
    .toSorted();
  const last = starts.at(-1) ?? '';
  assert.deepEqual([last > addMonths(TODAY, 4), last <= addMonths(TODAY, 6), starts[0]], [true, true, '2026-01-12']);
});

test('no hour is logged on or after today, and every task but the one blocked is done, under way or to do by its days', () => {
  const work = workOn(TODAY);
  const late = work.flatMap((task) => task.logged.filter((time) => (time.date ?? '') >= TODAY));
  const wrong = work.filter(({ item }) => {
    const due = item.due ?? '';
    const start = item.start ?? '';
    if (due < TODAY) return item.status !== 'Done' || item.closed !== due;
    return item.status !== (start <= TODAY ? 'In Progress' : 'To Do') || item.closed !== null;
  });
  assert.deepEqual([late, wrong.map(({ item }) => [item.key, item.status])], [[], [['DEMO-702', 'Blocked']]]);
});

test('a later day keeps the earlier timeline: the same tasks on the same days, the same hours before the earlier day', () => {
  const before = workOn(TODAY);
  const after = new Map(workOn(A_YEAR_ON).map((task) => [task.item.key, task]));
  const changed = before.filter(({ item, logged }) => {
    const later = after.get(item.key);
    const then = later?.logged.filter((time) => (time.date ?? '') < TODAY);
    const same = [item.title, item.start, item.due, item.assignee, item.estimate, logged];
    return (
      JSON.stringify([
        later?.item.title,
        later?.item.start,
        later?.item.due,
        later?.item.assignee,
        later?.item.estimate,
        then,
      ]) !== JSON.stringify(same)
    );
  });
  assert.deepEqual([changed.map(({ item }) => item.key), after.size > before.length], [[], true]);
});

test('the same day always gives the same work', () => {
  assert.deepEqual(workOn(TODAY), workOn(TODAY));
});

test('the week before each time off its person hands work over: half a week more than their norm, in that week', () => {
  const work = workOn(TODAY);
  const handOvers = work.filter((task) => task.item.title === 'Hand-over before time off').map(({ item }) => item);
  const aways = timeOffUntil(addMonths(TODAY, 6));
  const misplaced = handOvers.filter(
    (item) =>
      !aways.some(
        (away) =>
          away.person === item.assignee && addDays(away.from, -7) === item.start && addDays(away.from, -3) === item.due,
      ),
  );
  const rush = [...new Set(handOvers.map((item) => `${item.assignee ?? ''} ${String(item.estimate)}`))].toSorted();
  assert.deepEqual(
    [misplaced, rush],
    [[], ['acct-lee 60', 'acct-nadia 60', 'acct-omar 48', 'acct-sofia 60', 'acct-theo 36']],
  );
});

test("an invoice task is the PM seat's, marked so, on its milestone's last day, under that milestone", () => {
  const work = workOn(TODAY);
  const epics = new Map(work.filter((task) => task.item.type === 'epic').map((task) => [task.item.key, task.item]));
  const invoices = work.filter((task) => task.item.invoice === true);
  const wrong = invoices.filter(
    ({ item }) =>
      item.assignee !== 'acct-pm' ||
      item.labels?.join() !== 'invoice' ||
      epics.get(item.parent ?? '')?.due !== item.due,
  );
  assert.deepEqual([wrong, invoices.length > epics.size / 2], [[], true]);
});

test('every task key is unique and every task hangs on an epic of its project or names its project', () => {
  const work = workOn(A_YEAR_ON);
  const keys = new Set(work.map((task) => task.item.key));
  const homeless = work.filter((task) => task.project === null && !keys.has(task.item.parent ?? ''));
  assert.deepEqual([keys.size, homeless], [work.length, []]);
});

test('the studio started on 1 January 2026, and its first project on the first Monday after', () => {
  const first = workOn(TODAY).find((task) => task.item.type === 'epic');
  assert.deepEqual([STUDIO_START, first?.item.start, first?.item.key], ['2026-01-01', '2026-01-12', 'DEMO-101']);
});

test("the tracker pulls nothing, answers the day's work, says it was read now and ranks the latest project first", async () => {
  const tracker = new DemoTracker({ today: () => TODAY, minute: () => '2026-12-18T09:30' });
  await tracker.pull();
  const ranks = Object.values(await tracker.read());
  assert.deepEqual(
    [await tracker.tasks(), await tracker.pulledAt(), ranks.slice(0, 3), ranks.at(-1), tracker.address],
    [workOn(TODAY), '2026-12-18T09:30', [10, 8, 6], 1, 'demo'],
  );
});
