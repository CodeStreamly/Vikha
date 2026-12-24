// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The load's rules read from the shared settings as the design system's `GanttSettings.clamp` reads them: numbers
 * rounded into their bounds, a value that is no number at its default, a person's hours a month only as a whole number
 * from 0 to 300, the people switched off as the ids listed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { loadRulesOf } from '../src/loadRules.ts';
import type { SettingValue } from '../src/settings.ts';

test('nothing kept is the defaults: six weeks, under below 70 %, over above 100 %', () => {
  assert.deepEqual(loadRulesOf(null), {
    loadUnder: 70,
    loadOver: 100,
    horizonWeeks: 6,
    hoursMonth: new Map<string, number>(),
    hiddenPeople: [],
  });
});

test('a number is rounded into its bounds, and one that is no number keeps its default', () => {
  const read = (value: number | string | null): number[] => {
    const rules = loadRulesOf({ loadUnder: value, loadOver: value, horizonWeeks: value });
    return [rules.loadUnder, rules.loadOver, rules.horizonWeeks];
  };
  assert.deepEqual(read(12.4), [12, 100, 12]);
  assert.deepEqual(read(150.5), [95, 151, 26]);
  assert.deepEqual(read(-3), [0, 100, 1]);
  assert.deepEqual(read('3'), [3, 100, 3]);
  assert.deepEqual(read(null), [0, 100, 1]);
  assert.deepEqual(read('many'), [70, 100, 6]);
});

test('a person’s hours a month count only as a whole number from 0 to 300', () => {
  const kept: [string, SettingValue][] = [
    ['ann', { hours: 160 }],
    ['bo', { hours: '120' }],
    ['cy', { hours: 0 }],
    ['di', { hours: 300 }],
    ['ed', { hours: 160.5 }],
    ['fay', { hours: 301 }],
    ['gus', { hours: -1 }],
    ['hal', { hours: null }],
    ['ike', null],
    ['jo', {}],
  ];
  const people = Object.fromEntries(kept);
  const read = loadRulesOf({ people }).hoursMonth;
  assert.deepEqual(
    read,
    new Map([
      ['ann', 160],
      ['bo', 120],
      ['cy', 0],
      ['di', 300],
    ]),
  );
});

test('hours a month kept in a list or as a word are read as the design system reads them', () => {
  assert.deepEqual(loadRulesOf({ people: [{ hours: 90 }] }).hoursMonth, new Map([['0', 90]]));
  assert.deepEqual(loadRulesOf({ people: 'everyone' }).hoursMonth, new Map());
});

test('the people switched off are the ids in the list; anything else switches nobody off', () => {
  assert.deepEqual(loadRulesOf({ hiddenPeople: ['ann', 3, 'bo'] }).hiddenPeople, ['ann', 'bo']);
  assert.deepEqual(loadRulesOf({ hiddenPeople: 'ann' }).hiddenPeople, []);
});
