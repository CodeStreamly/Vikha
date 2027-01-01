// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a status a tracker's history names meant: by the workspace's match, then the usual names, then the category the
 * site's own list gives it by its id and by its name; the last one of the history is the status the task stands in now.
 */
import assert from 'node:assert/strict';
import type { WorkMeaning } from '@vikha/domain';
import { test } from 'vitest';
import type { RawHistory } from '../../src/infrastructure/atlassian/raw.ts';
import { USUAL_SHAPE, type ListedStatuses, type TrackerShape } from '../../src/infrastructure/atlassian/shape.ts';
import { taskOf } from '../../src/infrastructure/atlassian/tasks.ts';
import { makeChange, makeFields } from '../factories.ts';

/** A status as a history names it: what it was called that day, and its id. */
type Named = readonly [name: string | null, id: string | null];

/** A move from the first of these statuses to the second on this day of December 2026. */
function moved(day: string, [fromString, from]: Named, [toString, to]: Named): RawHistory {
  return { created: `2026-12-${day}T09:00:00.000+0200`, items: [makeChange({ fromString, from, toString, to })] };
}

/** «To Do» and «Done» of the site, as its histories name them. */
const [TO_DO, DONE] = [
  ['To Do', '1'],
  ['Done', '3'],
] as const;

/** The list of a site: these statuses, each by its id, its name and its category. */
function makeListed(rows: readonly (readonly [id: string, name: string, category: string])[]): ListedStatuses {
  return Object.fromEntries(rows.map(([id, name, category]) => [id, { name, category }]));
}

/** The site's list: a status of each category, and two of one name in two projects, for two names. */
const LISTED = makeListed([
  ['4', 'In Development', 'indeterminate'],
  ['5', 'Shipped', 'done'],
  ['6', 'Someday', 'new'],
  ['7', 'Checking', 'indeterminate'],
  ['8', 'Checking', 'indeterminate'],
  ['9', 'Held', 'indeterminate'],
  ['10', 'Held', 'new'],
  ['11', 'Blocked', 'indeterminate'],
]);

/** The usual site with this list of its own. */
const SITE: TrackerShape = { ...USUAL_SHAPE, listed: LISTED };

/** The same site in a workspace whose match names its own words alone. */
const MATCHED: TrackerShape = { ...SITE, statuses: { 'Code Review': 'In Review', 'In Development': 'Blocked' } };

/** What a status meant that a task, done now, went through. */
function meantOf(named: Named, shape: TrackerShape): readonly (WorkMeaning | undefined)[] {
  const fields = makeFields({ status: { name: 'Done', statusCategory: { key: 'done' } } });
  const histories = [moved('03', TO_DO, named), moved('17', named, DONE)];
  const [first, last] = taskOf({ key: 'AC-1', fields, changelog: { histories } }, shape).beginning.moves;
  return [first?.to, last?.from];
}

/** How a history names a status, on which site, and what it meant. */
const PAST: readonly (readonly [string, Named, TrackerShape, WorkMeaning])[] = [
  ['one the list has by its id, called otherwise that day', ['Doing', '4'], SITE, 'progress'],
  ['one the list has by its id alone, with no name', [null, '4'], SITE, 'progress'],
  ['one of the end by its id', ['Released', '5'], SITE, 'done'],
  ['one not started by its id, whatever another of its name is', ['Checking', '6'], SITE, 'todo'],
  ['one the list has by its name, its id not in the list', ['In Development', '40'], SITE, 'progress'],
  ['one the list has by its name, with no id', ['Shipped', null], SITE, 'done'],
  ['one of two of a name alike in category', ['Checking', '40'], SITE, 'progress'],
  ['one of two of a name that differ in category', ['Held', '40'], SITE, 'todo'],
  ['one of two of a name that differ, by its id', ['Held', '9'], SITE, 'progress'],
  ['one of a usual name, whatever its category', ['Blocked', '11'], SITE, 'blocked'],
  ['one the match names, before the list', ['In Development', '4'], MATCHED, 'blocked'],
  ['one of a usual name the match leaves out', ['In Progress', '40'], MATCHED, 'progress'],
  ['one nothing tells of', ['Polishing', '40'], SITE, 'todo'],
  ['one whose id is a word every object knows', ['Polishing', 'constructor'], SITE, 'todo'],
  ['one in a copy kept before the list was read', ['In Development', '4'], USUAL_SHAPE, 'todo'],
];

test.each(PAST)('AC2: %s meant what it is known by', (_name, named, shape, means) => {
  assert.deepEqual(meantOf(named, shape), [means, means]);
});

test('AC2: the status a task came to last is the one it stands in, whatever it was called then', () => {
  const histories = [moved('02', TO_DO, ['Doing', '40'])];
  const { beginning } = taskOf({ key: 'AC-1', fields: makeFields(), changelog: { histories } });
  assert.deepEqual(beginning.moves, [{ on: '2026-12-02', from: 'todo', to: 'progress' }]);
});

/** A task the workspace's own word «On hold» says is blocked, with this history. */
function heldSince(histories: RawHistory[]): string | null | undefined {
  const status = { name: 'On hold', statusCategory: { key: 'indeterminate' } };
  const statuses = { ...USUAL_SHAPE.statuses, 'On hold': 'Blocked' } as const;
  return taskOf({ key: 'AC-1', fields: makeFields({ status }), changelog: { histories } }, { ...USUAL_SHAPE, statuses })
    .item.blockedSince;
}

test('a task is blocked since it came to a status that means so in the workspace’s own words', () => {
  const [held, review] = [
    ['On hold', '12'],
    ['In Review', '13'],
  ] as const;
  assert.equal(heldSince([moved('03', TO_DO, held)]), '2026-12-03');
  assert.equal(
    heldSince([moved('03', TO_DO, held), moved('05', held, review), moved('08', review, held)]),
    '2026-12-08',
  );
});

test('a blocked task moved from one status that means so to another is blocked since the first', () => {
  const [held, blocked] = [
    ['On hold', '12'],
    ['Blocked', '11'],
  ] as const;
  assert.equal(heldSince([moved('03', TO_DO, blocked), moved('05', blocked, held)]), '2026-12-03');
  assert.equal(heldSince([]), undefined);
});
