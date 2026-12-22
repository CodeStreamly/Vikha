// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where problems go over HTTP (#338): the request that reads it, and how each answer comes back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpProblems } from '../../src/infrastructure/httpProblems.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';

/** What the page reads of this answer with this status. */
const read = (body: unknown, status = 200) => httpProblems(fakeServer(status, body).fetchFn).read();

void test('AC6: read is GET /api/workspace/problems, and each choice comes back with its address and nothing else', async () => {
  const s = fakeServer(200, { to: 'off' });
  await httpProblems(s.fetchFn).read();
  const choices = [
    { to: 'github', token: 'x' },
    { to: 'link', link: 'https://forms.lumen.example', email: '' },
    { to: 'email', email: makeEmail('help') },
    { to: 'off' },
  ];
  assert.deepEqual(await Promise.all(choices.map((choice) => read(choice))), [
    { to: 'github' },
    { to: 'link', link: 'https://forms.lumen.example' },
    { to: 'email', email: makeEmail('help') },
    { to: 'off' },
  ]);
  assert.deepEqual(s.calls, ['GET /api/workspace/problems']);
});

void test('an answer the page cannot read is refused, never taken for GitHub', async () => {
  const broken = [{ to: 'slack' }, { to: 'link' }, { to: 'email', email: 7 }, {}, null];
  assert.deepEqual(await outcomesOf(broken, read), Array<string>(5).fill('HTTP 200'));
});

void test('a person not in the workspace, and a server that failed, are the rejection', async () => {
  await assert.rejects(read({ error: 'You are not in this workspace' }, 403), { name: 'NoAccessError' });
  await assert.rejects(read({ error: 'Something went wrong on the server', code: 'r-1' }, 500), {
    name: 'ServerFailureError',
  });
});
