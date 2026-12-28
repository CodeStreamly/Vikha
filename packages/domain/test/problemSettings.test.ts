// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The settings the problems are found by, from the shared ones: the defaults, the bounds, and what is switched off.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { problemSettingsOf } from '../src/problemSettings.ts';
import { makeLoadRules, makeProblemSettings } from './plans.ts';

test('without settings kept, the problems are found by the defaults', () => {
  assert.deepEqual([problemSettingsOf(null), problemSettingsOf({})], [makeProblemSettings(), makeProblemSettings()]);
});

test('how long work may stay blocked is rounded into 1 to 20 working days; no number is the default', () => {
  const limits = [0, 1, 4.6, 20, 25, 'many'].map((blockedLimit) => problemSettingsOf({ blockedLimit }).blockedLimit);
  assert.deepEqual(limits, [1, 1, 5, 20, 20, 3]);
});

test('how many days ahead a milestone is near is rounded into 1 to 60; no number is two weeks', () => {
  const kept = [0, 1, 29.5, 60, 75, 'soon', undefined];
  assert.deepEqual(
    kept.map((soonDays) => problemSettingsOf(soonDays === undefined ? {} : { soonDays }).soonDays),
    [1, 1, 30, 60, 60, 14, 14],
  );
});

test('the projects and people switched off are the ids kept, and empty projects go only when Settings hides them', () => {
  const kept = { hiddenProjects: ['site', 7], hiddenPeople: ['dana'], emptyProjects: 'hide' };
  assert.deepEqual(problemSettingsOf(kept), {
    ...makeProblemSettings({ load: makeLoadRules({ hiddenPeople: ['dana'] }) }),
    ...{ hiddenProjects: ['site'], isEmptyHidden: true },
  });
  assert.equal(problemSettingsOf({ emptyProjects: 'show' }).isEmptyHidden, false);
});

test('the projects without end are those Settings runs so; a dated one, another word and no map name none', () => {
  const kept = [{ site: 'ongoing', app: 'dated', shop: 'never' }, null, 'ongoing', 7];
  assert.deepEqual(
    kept.map((deadlines) => [...problemSettingsOf({ deadlines }).ongoing]),
    [['site'], [], [], []],
  );
});

test('the load’s limits and a person’s hours a month are Settings’, as «People» counts by them', () => {
  const kept = { loadOver: 120, horizonWeeks: 2, people: { dana: { hours: 80 } } };
  const hoursMonth = new Map([['dana', 80]]);
  assert.deepEqual(problemSettingsOf(kept).load, makeLoadRules({ loadOver: 120, horizonWeeks: 2, hoursMonth }));
});
