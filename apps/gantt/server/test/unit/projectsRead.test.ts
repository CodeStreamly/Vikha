// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects of a site read page by page (#410) where its pages leave out what a page may: how many projects there
 * are, which page is the last, the list itself.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { JiraAccounts, projectsOn } from '../../src/infrastructure/atlassian/accounts.ts';
import { makeEmail } from '../factories.ts';
import { answer, answersInTurn } from '../http.ts';

/** Acme's account, and a key typed for it. */
function makeSignIn(): { site: string; email: string; token: string } {
  return { site: 'https://acme.example', email: makeEmail('pm'), token: 'typed-1' };
}

test('a site that says neither how many projects it has nor which page is the last is read to an empty page', async () => {
  const [send, asked] = answersInTurn(
    answer({ accountId: 'pm-1', displayName: 'Pat Lee' }),
    answer({ values: [{ id: '1', key: 'AC', name: 'Acme' }] }),
    answer({ values: [{ id: '2', key: 'LUM', name: 'Lumen Works' }] }),
    answer({}),
  );
  assert.deepEqual(await new JiraAccounts(send).seenBy(makeSignIn()), {
    who: 'Pat Lee',
    projects: [
      { key: 'AC', name: 'Acme' },
      { key: 'LUM', name: 'Lumen Works' },
    ],
  });
  assert.equal(asked.length, 4);
});

test('a site that says only how many projects it has is read until they are all held, and no further', async () => {
  const [send, asked] = answersInTurn(
    answer({ accountId: 'pm-1', displayName: 'Pat Lee' }),
    answer({ values: [{ id: '1', key: 'AC', name: 'Acme' }], total: 2 }),
    answer({ values: [{ id: '2', key: 'LUM', name: 'Lumen Works' }], total: 2 }),
  );
  const { projects } = await new JiraAccounts(send).seenBy(makeSignIn());
  assert.deepEqual([projects.map(({ key }) => key), asked.length], [['AC', 'LUM'], 3]);
});

test('fifty projects chosen are asked for at once, and the site for no other', async () => {
  const asked: unknown[] = [];
  const keys = Array.from({ length: 50 }, (_one, index) => `P${String(index)}`);
  const found = await projectsOn(({ params }) => {
    asked.push(params?.['keys']);
    return Promise.resolve(JSON.stringify({ values: [{ id: '1', key: 'P1', name: 'Acme' }], isLast: true }));
  }, keys);
  assert.deepEqual([found, asked], [[{ id: '1', key: 'P1', name: 'Acme' }], [keys]]);
});
