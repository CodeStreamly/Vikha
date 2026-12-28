// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** One project of a Jira looked for by its key (#729), over a fake network: asked for alone, and found under that key only. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { JiraAccounts } from '../../src/infrastructure/atlassian/accounts.ts';
import { makeEmail } from '../factories.ts';
import { answer } from '../http.ts';
import { FakeJira } from '../jiraSite.ts';

/** Acme's site, its account and its token. */
const SIGNED_IN = { site: 'https://acme.example', email: makeEmail('pm'), token: 'token-1' };

test('AC3: the project is asked for by its key alone, and found with the id its tasks name it by', async () => {
  const jira = new FakeJira();
  const source = 'https://acme.example project 10002';
  assert.deepEqual(await new JiraAccounts(jira.send).found(SIGNED_IN, 'LUM'), {
    key: 'LUM',
    name: 'Lumen App',
    source,
  });
  assert.deepEqual(
    jira.asked.map(({ url }) => new URL(url).searchParams.getAll('keys')),
    [['LUM']],
  );
});

test('AC3: a project the site answers under another key is not the one asked for', async () => {
  const values = [{ id: '10002', key: 'LUM', name: 'Lumen App' }];
  const accounts = new JiraAccounts(() => Promise.resolve(answer({ values, isLast: true })));
  assert.equal(await accounts.found(SIGNED_IN, 'OLD'), null);
});
