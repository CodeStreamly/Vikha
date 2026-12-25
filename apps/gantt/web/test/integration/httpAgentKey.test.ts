// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's agent key over HTTP (#417): what is asked of the server, and how its answers and refusals come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpAgentKey } from '../../src/infrastructure/httpAgentKey.ts';
import { fakeServer } from '../fixtures.ts';
import { makeKeptState, makeKeyState } from '../keys.ts';

void test('the key is read with GET, issued with POST, replaced with PUT and removed with DELETE, in the workspace named', async () => {
  const s = fakeServer(200, { ...makeKeptState(), key: 'key-1' });
  const source = httpAgentKey(s.fetchFn);
  await source.read('acme-1');
  await source.issue('acme-1', null);
  await source.replace('acme-1', 'mark-1');
  await source.remove('a/b', '2026-12-03T18:15:00.000001Z&x=1');
  assert.deepEqual(s.calls, [
    'GET /api/workspaces/acme-1/agent-key',
    'POST /api/workspaces/acme-1/agent-key',
    'PUT /api/workspaces/acme-1/agent-key?seen=mark-1',
    'DELETE /api/workspaces/a%2Fb/agent-key?seen=2026-12-03T18%3A15%3A00.000001Z%26x%3D1',
  ]);
});

void test('a state comes back as answered, and a new key with the state after it', async () => {
  const made = { ...makeKeptState(), key: 'key-1' };
  assert.deepEqual(await httpAgentKey(fakeServer(200, makeKeyState()).fetchFn).read('acme-1'), makeKeyState());
  assert.deepEqual(await httpAgentKey(fakeServer(200, made).fetchFn).replace('acme-1', 'mark-1'), made);
});

void test('who set a key is told whole or not at all', async () => {
  const kept = makeKeptState({ set: null });
  const read = (set: unknown) => httpAgentKey(fakeServer(200, { ...kept, set }).fetchFn).read('acme-1');
  const answers = [await read({ by: 'Dana' }), await read({ at: '2026-12-03T18:15:00Z' })];
  assert.deepEqual(answers, [kept, kept]);
});

void test('a state the page cannot read is refused: one it does not know, no address, a mark that does not fit it', async () => {
  const { address: _address, ...nowhere } = makeKeyState();
  const read = (body: unknown) => httpAgentKey(fakeServer(200, body).fetchFn).read('acme-1');
  await assert.rejects(read({ ...makeKeyState(), state: 'lost' }), { message: 'HTTP 200' });
  await assert.rejects(read(nowhere), { message: 'HTTP 200' });
  await assert.rejects(read(makeKeptState({ mark: null })), { message: 'HTTP 200' });
  await assert.rejects(read(makeKeyState({ mark: 'mark-1' })), { message: 'HTTP 200' });
});

void test('an answer to an act is refused with no key in it, and with a state the page does not know', async () => {
  const issue = (body: unknown) => httpAgentKey(fakeServer(200, body).fetchFn).issue('acme-1', null);
  await assert.rejects(issue(makeKeptState()), { message: 'HTTP 200' });
  await assert.rejects(issue({ ...makeKeyState(), state: 'lost', key: 'key-1' }), { message: 'HTTP 200' });
});

for (const [status, kind] of [
  [403, 'notOwner'],
  [410, 'gone'],
  [409, 'changed'],
] as const) {
  void test(`a refusal comes back with its kind, ${kind}, and the server's words`, async () => {
    const s = fakeServer(status, { error: 'Not now', kind });
    const refused = { name: 'AgentKeyRefusedError', kind, message: 'Not now' };
    await assert.rejects(httpAgentKey(s.fetchFn).issue('acme-1', null), refused);
  });
}

void test('a refusal with no words of its own says its kind, and one of an unknown kind is no refusal of the key', async () => {
  await assert.rejects(httpAgentKey(fakeServer(410, { kind: 'gone' }).fetchFn).read('acme-1'), { message: 'gone' });
  const unknown = fakeServer(500, { error: 'Broken', kind: 'other' });
  await assert.rejects(httpAgentKey(unknown.fetchFn).read('acme-1'), { name: 'Error', message: 'Broken' });
});

void test('nobody signed in is told so, and an answer that is no JSON by its status', async () => {
  const s = fakeServer(401, { error: 'Enter first' });
  await assert.rejects(httpAgentKey(s.fetchFn).remove('acme-1', 'mark-1'), {
    name: 'NoAccessError',
    message: 'Enter first',
  });
  const broken = httpAgentKey(async () => ({ ok: false, status: 502, json: () => Promise.reject(new Error('no')) }));
  await assert.rejects(broken.read('acme-1'), { message: 'HTTP 502' });
});
