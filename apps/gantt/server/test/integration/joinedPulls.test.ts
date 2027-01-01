// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the folder of a tracker's tasks tells after a pull was joined with the one kept before it (#235): the tasks, when
 * each was changed, what tells their projects, and which of them this pull brought.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PullFound } from '../../src/application/taskCopyPorts.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import type { CacheState } from '../../src/infrastructure/atlassian/cacheState.ts';
import { Joining, type MadeOver } from '../../src/infrastructure/atlassian/joining.ts';
import { folder } from '../serving.ts';

/** When each task was changed, by its key. */
type Stamps = Readonly<Record<string, string>>;

/** Three moments of a day, as the tracker writes them. */
const [EARLY, NOON, LATE] = [
  '2026-12-03T09:00:00.000+0200',
  '2026-12-03T12:00:00.000+0200',
  '2026-12-03T18:00:00.000+0200',
];

/** A task's text, titled for the pull it is of. */
function bodyOf(key: string, title: string): string {
  return JSON.stringify({ key, fields: { summary: title } });
}

/** The folder a pull left with these tasks, titled `mine`, and this state beside them. */
function leftBy(updated: Stamps, state: CacheState = {}): JiraCache {
  const cache = new JiraCache(folder());
  for (const key of Object.keys(updated)) cache.saveText(bodyOf(key, 'mine'));
  cache.writeState({ ...state, updated: { ...updated } });
  return cache;
}

/** What a pull was made over: the second pull, with these tasks, of which it brought these. */
function makeOver(updated: Stamps, brought: readonly string[], pull = 2): MadeOver {
  return { pull, state: { updated: { ...updated } }, brought };
}

/** The pull kept meanwhile, the third, with these tasks and this state beside them. */
function makeFound(updated: Stamps, state: CacheState = {}, pull = 3): PullFound {
  const kept = { asOf: '2026-12-03T19:40', isPart: false, failure: null };
  return { pull, ...kept, keys: Object.keys(updated), state: JSON.stringify({ ...state, updated }) };
}

/** The titles the folder has, by the tasks' keys. */
function titlesIn(cache: JiraCache): Stamps {
  return Object.fromEntries(cache.keys().map((key) => [key, cache.item(key).fields?.summary ?? '']));
}

/** What is told after the pull in the folder is joined with the one found, which brought all of its tasks. */
function joined(cache: JiraCache, over: MadeOver, found: PullFound): MadeOver | null {
  const joining = new Joining(cache, over, found);
  joining.take(found.keys.map((key) => ({ key, body: bodyOf(key, 'theirs') })));
  return joining.done();
}

test('of two pulls each task and its moment are of the later change, and of the one kept where both have the same', () => {
  const cache = leftBy({ 'ACME-1': LATE, 'ACME-2': NOON, 'ACME-3': EARLY });
  const over = makeOver({ 'ACME-1': EARLY, 'ACME-2': EARLY, 'ACME-3': EARLY }, ['ACME-1', 'ACME-2']);
  const next = joined(cache, over, makeFound({ 'ACME-1': NOON, 'ACME-2': NOON, 'ACME-3': LATE }));
  assert.deepEqual(
    [titlesIn(cache), cache.state().updated, next?.brought],
    [
      { 'ACME-1': 'mine', 'ACME-2': 'theirs', 'ACME-3': 'theirs' },
      { 'ACME-1': LATE, 'ACME-2': NOON, 'ACME-3': LATE },
      ['ACME-1'],
    ],
  );
});

test('a task the other pull found gone is told no more, though this one brought a change of it', () => {
  const cache = leftBy({ 'ACME-1': LATE, 'ACME-2': LATE });
  const over = makeOver({ 'ACME-1': EARLY, 'ACME-2': EARLY }, ['ACME-1', 'ACME-2']);
  const next = joined(cache, over, makeFound({ 'ACME-2': EARLY }));
  assert.deepEqual([cache.keys(), cache.state().updated, next?.brought], [['ACME-2'], { 'ACME-2': LATE }, ['ACME-2']]);
});

test('a pull that read other fields stays whole: what the other found gone is there, and all of it is to be kept', () => {
  const cache = leftBy({ 'ACME-1': NOON, 'ACME-2': NOON }, { fields: 'summary' });
  const over = makeOver({ 'ACME-1': EARLY, 'ACME-2': NOON }, ['ACME-1']);
  const next = joined(cache, over, makeFound({ 'ACME-1': LATE }, { fields: 'summary,status' }));
  assert.deepEqual([titlesIn(cache), next?.brought], [{ 'ACME-1': 'mine', 'ACME-2': 'mine' }, ['ACME-1', 'ACME-2']]);
});

test('a pull is joined only with one kept after the one it was made over: a copy put back to an earlier one is not', () => {
  const titles = [1, 2, 3].map((pull) => {
    const cache = leftBy({ 'ACME-1': EARLY });
    joined(cache, makeOver({ 'ACME-1': EARLY }, []), makeFound({ 'ACME-1': NOON }, {}, pull));
    return titlesIn(cache)['ACME-1'];
  });
  assert.deepEqual(titles, ['mine', 'mine', 'theirs']);
});

test('a pull that changed no task is kept again only where it read a status the kept one does not tell of', () => {
  const [todo, done] = [
    { name: 'To Do', category: 'new' },
    { name: 'Done', category: 'done' },
  ];
  const next = [{ '1': todo }, { '1': todo, '2': done }, { '1': todo, '3': done }].map((statuses) => {
    const cache = leftBy({ 'ACME-1': NOON }, { statuses });
    const found = makeFound({ 'ACME-1': NOON }, { statuses: { '1': todo, '2': done } });
    return [joined(cache, makeOver({ 'ACME-1': NOON }, []), found)?.pull, cache.state().kept];
  });
  assert.deepEqual(next, [
    [undefined, 3],
    [undefined, 3],
    [3, undefined],
  ]);
});

test('the names of the projects and their own keys are of both pulls, as this one read them where both did', () => {
  const site = 'https://acme.example';
  const cache = leftBy(
    { 'ACME-1': NOON },
    { projects: { site, names: { '1': 'Acme Website', '2': 'Lumen App' }, own: { ACME: '1', LUM: '2' } } },
  );
  const theirs = { site, names: { '1': 'Acme Site', '3': 'Harbor' }, own: { ACME: '9', HARB: '3' } };
  joined(cache, makeOver({ 'ACME-1': EARLY }, ['ACME-1']), makeFound({ 'ACME-1': EARLY }, { projects: theirs }));
  const { names, own } = cache.state().projects ?? {};
  assert.deepEqual(
    [names, own],
    [
      { '1': 'Acme Website', '2': 'Lumen App', '3': 'Harbor' },
      { ACME: '1', LUM: '2', HARB: '3' },
    ],
  );
});
