// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's server over HTTP: the delete posted with the name, the server's refusals told apart from its
 * failures.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestRefusedError } from '../../src/application/ports.ts';
import { httpWorkspace } from '../../src/infrastructure/httpWorkspace.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';

void test('a delete is POST /api/workspace/delete with the name, asking to be told whether it was the copy’s last', async () => {
  const s = fakeServer(200, { last: true });
  const told = [await httpWorkspace(s.fetchFn).remove('Acme')];
  told.push(await httpWorkspace(fakeServer(200, { last: false }).fetchFn).remove('Acme'));
  assert.deepEqual([s.calls, told], [['POST /api/workspace/delete {"name":"Acme","tell":"last"}'], [true, false]]);
});

void test('an answer that does not say what the copy holds then is a failure, not taken for a yes or a no', async () => {
  const outcomes = await outcomesOf([{}, { last: 'yes' }, null], (answer) =>
    httpWorkspace(fakeServer(200, answer).fetchFn).remove('Acme'),
  );
  assert.deepEqual(outcomes, ['HTTP 200', 'HTTP 200', 'HTTP 200']);
});

void test("each refusal the server gives is a RequestRefusedError with the server's reason", async () => {
  const refusals: [number, string][] = [
    [400, 'name: Too small: expected string to have >=1 characters'],
    [401, 'Sign in first'],
    [403, 'Only the workspace’s owner may delete it'],
    [422, "Type the workspace's name, Acme, to delete it"],
  ];
  const told = await Promise.all(
    refusals.map(async ([status, error]) =>
      httpWorkspace(fakeServer(status, { error }).fetchFn)
        .remove('Lumen Works')
        .catch((refused: unknown) => [refused instanceof RequestRefusedError, String(refused)]),
    ),
  );
  assert.deepEqual(told, [
    [true, 'Error: name: Too small: expected string to have >=1 characters'],
    [true, 'Error: Sign in first'],
    [true, 'Error: Only the workspace’s owner may delete it'],
    [true, "Error: Type the workspace's name, Acme, to delete it"],
  ]);
});

void test('a delete at an address that is no workspace’s any more is told apart from every other not found', async () => {
  const error = 'There is no workspace at this address';
  const gone = fakeServer(404, { error, reason: 'no-workspace', home: 'https://vikha.local' });
  assert.equal(await httpWorkspace(gone.fetchFn).remove('Acme'), null);
  const others: [number, object][] = [
    [404, { error: 'Not Found' }],
    [500, { error, reason: 'no-workspace' }],
  ];
  const outcomes = await outcomesOf(others, ([status, body]) =>
    httpWorkspace(fakeServer(status, body).fetchFn).remove('Acme'),
  );
  assert.deepEqual(outcomes, ['HTTP 404', 'HTTP 500']);
});

void test('a failure of the server is an Error with its status, never a refusal', async () => {
  await assert.rejects(
    httpWorkspace(fakeServer(500, { error: 'Something went wrong on the server' }).fetchFn).remove('Acme'),
    {
      name: 'Error',
      message: 'HTTP 500',
    },
  );
  const unreadable = fakeServer(403, null);
  unreadable.fetchFn = async () => ({
    ok: false,
    status: 403,
    json: async () => Promise.reject(new SyntaxError('not JSON')),
  });
  await assert.rejects(httpWorkspace(unreadable.fetchFn).remove('Acme'), {
    name: 'Error',
    message: 'HTTP 403',
    cause: new SyntaxError('not JSON'),
  });
});
