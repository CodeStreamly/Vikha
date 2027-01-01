// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The stores of what GanttApp saves besides the settings, made together over one fetch: each asks its own endpoint of
 * the page's server through it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SavingStores } from '../../src/application/savingStores.ts';
import { httpKept } from '../../src/infrastructure/httpKept.ts';
import { fakeServer } from '../fixtures.ts';
import { makeOwnTask } from '../ownTasks.ts';
import { makeKeptLists } from '../workLists.ts';

/** Who changes what is kept, and in words what. */
const SAID = { by: 'dev-1', comment: '', summary: 's' };

/** A server that has an answer for every store, a photo's included, and the stores over its fetch. */
function fakeKept(): { readonly calls: readonly string[]; readonly stores: SavingStores } {
  const kept = {
    rate: 1.07,
    mark: {},
    project: {},
    timeOff: {},
    person: {},
    notes: {},
    work: makeKeptLists(),
    task: makeOwnTask(),
  };
  const { calls, fetchFn } = fakeServer(200, kept);
  const photo = { headers: new Headers(), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };
  return { calls, stores: httpKept(async (input, init) => ({ ...(await fetchFn(input, init)), ...photo })) };
}

/** Each store with one thing asked of it, and the request that makes. */
const ASKED: readonly [keyof SavingStores, (stores: SavingStores) => Promise<unknown>, string][] = [
  ['money', ({ money }) => money.rate('2026-12-01', 'EUR'), 'GET /api/rates?date=2026-12-01&currency=EUR'],
  [
    'decisions',
    ({ decisions }) => decisions.mark({ key: 'K-1', mark: 'shared', on: true }, { action: 'item.mark', ...SAID }),
    'POST /api/problems/marks',
  ],
  [
    'projects',
    ({ projects }) =>
      projects.rename('site', { id: 'site', name: 'Site', formerNames: [] }, { action: 'project.edit', ...SAID }),
    'POST /api/projects/site',
  ],
  [
    'timeOff',
    ({ timeOff }) =>
      timeOff.save(
        { person: 'dev-1', from: '2026-12-07', to: '2026-12-09' },
        { action: 'timeOff.ask', seen: null, ...SAID },
      ),
    'POST /api/time-off',
  ],
  [
    'cards',
    ({ cards }) => cards.save({ id: 'dev-1', name: 'Dana', short: 'D', norm: 40 }, { action: 'person.edit', ...SAID }),
    'POST /api/people/dev-1/card',
  ],
  [
    'work',
    ({ work }) =>
      work.change({ action: 'work.add', list: 'statuses', entry: { name: 'On hold', means: 'waiting' } }, ''),
    'POST /api/workspace/work',
  ],
  ['tasks', ({ tasks }) => tasks.comment('AC-1', { text: 'Agreed' }), 'POST /api/tasks/AC-1/comments'],
  ['notes', ({ notes }) => notes.read(), 'GET /api/notes'],
  ['profile', ({ profile }) => profile.picture('dev-1'), 'GET /api/people/dev-1/picture'],
];

for (const [store, ask, request] of ASKED) {
  void test(`what the store «${store}» is asked goes through the fetch it was given, as ${request}`, async () => {
    const { calls, stores } = fakeKept();
    await ask(stores);
    assert.deepEqual(
      calls.map((call) => call.split(' ', 2).join(' ')),
      [request],
    );
  });
}

void test('each new task is made under an id of its own', () => {
  const { tasks } = fakeKept().stores;
  const ids = [tasks.newId(), tasks.newId()];
  assert.deepEqual(
    ids.map((id) => id.length),
    [36, 36],
  );
  assert.notEqual(ids[0], ids[1]);
});
