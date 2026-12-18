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
import { fakeServer } from '../fixtures.ts';

void test('a delete is POST /api/workspace/delete with the name, done once the server answers 204', async () => {
  const s = fakeServer(204, null);
  await httpWorkspace(s.fetchFn).remove('Acme');
  assert.deepEqual(s.calls, ['POST /api/workspace/delete {"name":"Acme"}']);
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
