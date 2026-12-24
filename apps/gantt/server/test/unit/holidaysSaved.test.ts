// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The public holidays a workspace keeps (#425): its country, the listed days it works on and the days off it adds, a
 * day off already refused.
 */
import assert from 'node:assert/strict';
import type { WorkspaceHolidays } from '@vikha/domain';
import { test } from 'vitest';
import { COUNTRIES, HOLIDAYS } from '../../src/common/workspaceSettings.ts';
import { holidayLists } from '../../src/domain/publicHolidays.ts';
import { holidaysIn, holidaysSaved } from '../../src/domain/holidaysSaved.ts';
import { changedWorkspace } from '../../src/domain/workspaceChange.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeWorkspaceChange, makeWorkspaceHolidays } from '../workspaces.ts';

/** A day off the workspace adds: New Year's Eve of 2026. */
function makeDayOff(over: Partial<WorkspaceHolidays['own'][number]> = {}): WorkspaceHolidays['own'][number] {
  return { date: '2026-12-31', name: 'Office closed', ...over };
}

test('AC2: a workspace that said nothing of public holidays has none', () => {
  assert.deepEqual(holidaysIn(undefined), { country: 'none', off: [], own: [] });
  assert.deepEqual(holidaysIn(makeWorkspaceHolidays()), makeWorkspaceHolidays());
});

test('AC3: a save keeps the country, the days worked on and the days added, each in the order of the days', () => {
  const [first, last] = [makeDayOff(), makeDayOff({ date: '2027-05-04' })];
  const holidays = makeWorkspaceHolidays({ off: ['2027-01-06', '2026-12-24', '2027-01-06'], own: [last, first] });
  const { settings } = changedWorkspace(makeKeptWorkspace(), makeWorkspaceChange({ token: 'token-2', holidays }), {});
  assert.deepEqual(settings.holidays, { country: 'PL', off: ['2026-12-24', '2027-01-06'], own: [first, last] });
});

test('AC3: a day off by the country’s list, or added already, is refused; one worked on may be added', () => {
  const saved = (over: Partial<WorkspaceHolidays>): WorkspaceHolidays =>
    holidaysSaved(makeWorkspaceHolidays({ off: [], ...over }), holidaysIn(undefined));
  const [epiphany, eve] = [makeDayOff({ date: '2027-01-06' }), makeDayOff()];
  const taken = { name: 'RefusedError', message: '2027-01-06 is a day off already' };
  assert.throws(() => saved({ own: [eve, epiphany] }), taken);
  assert.throws(() => saved({ own: [epiphany] }), taken);
  assert.throws(() => saved({ own: [eve, eve] }), { message: '2026-12-31 is a day off already' });
  assert.deepEqual(saved({ own: [epiphany], off: ['2027-01-06'] }).own, [epiphany]);
  assert.deepEqual(saved({ own: [epiphany], country: 'none' }).own, [epiphany]);
});

test('a save that adds no day keeps the country and the days it works on, with no day of its own', () => {
  const asked = makeWorkspaceHolidays({ off: ['2027-01-06'], own: [] });
  assert.deepEqual(holidaysSaved(asked, holidaysIn(undefined)), { country: 'PL', off: ['2027-01-06'], own: [] });
});

test('a day added before stays when the workspace moves to a country whose list has it', () => {
  const held = makeWorkspaceHolidays({ country: 'none', off: [], own: [makeDayOff({ date: '2027-01-06' })] });
  assert.deepEqual(holidaysSaved({ ...held, country: 'PL' }, held), { ...held, country: 'PL' });
});

test('a day of public holidays is one before 2100, worked on or added', () => {
  const [last, after] = ['2099-12-31', '2100-01-01'].map((date) =>
    HOLIDAYS.safeParse(makeWorkspaceHolidays({ off: [date], own: [makeDayOff({ date })] })),
  );
  assert.deepEqual(
    [last?.error, after?.error?.issues.map(({ path, message }) => [path.join('.'), message])],
    [
      undefined,
      [
        ['off.0', 'a day before 2100'],
        ['own.0.date', 'a day before 2100'],
      ],
    ],
  );
});

test('the countries a save may name are those Vikha has a list for, and none', () => {
  assert.deepEqual(COUNTRIES, [...Object.keys(holidayLists('2026-12-23')), 'none']);
});
