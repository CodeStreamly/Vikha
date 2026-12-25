// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The two clients in memory behave as the stores they stand for, with the defaults the tests write out. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { AT, makePassing, makeToTry, MemoryClients, MemoryTrials } from '../signInClients.ts';

test('a client to try is client-2 for a company; Dana of Acme passes; an override changes only its field', () => {
  assert.deepEqual(
    [makeToTry(), makePassing(), makeToTry({ id: 'client-3' }).secret, makePassing({ domain: null }).email],
    [
      { id: 'client-2', audience: 'company', secret: 'client-secret-2' },
      { name: 'Dana Reyes', email: 'dana@acme.example', domain: 'acme.example' },
      ...['client-secret-2', 'dana@acme.example'],
    ],
  );
});

test('each save is an attempt of its own, and only the last one fails', async () => {
  const trials = new MemoryTrials();
  const [first, second] = [await trials.keep(makeToTry(), 'Dana'), await trials.keep(makeToTry(), 'Omar')];
  await trials.fail(first.attempt, { kind: 'cancelled', reason: '' });
  const late = trials.trial?.failure;
  await trials.fail(second.attempt, { kind: 'cancelled', reason: '' });
  assert.deepEqual(
    [first.attempt, second.attempt, late, trials.trial?.failure, trials.trial?.set],
    ['attempt-1', 'attempt-2', null, { kind: 'cancelled', reason: '', at: AT }, { by: 'Omar', at: AT }],
  );
});

test('the client in use is the last trial’s, closed to its account’s company; an account of none is refused', async () => {
  const clients = new MemoryClients();
  const { attempt } = await clients.trials.keep(makeToTry(), 'Dana');
  const other = await clients.keep('attempt-9', makePassing());
  await assert.rejects(clients.keep(attempt, makePassing({ domain: null })), /of no company/);
  const used = await clients.keep(attempt, makePassing());
  assert.deepEqual(
    [other, used?.id, used?.audience, used?.tested?.at, clients.trials.trial],
    [null, 'client-2', { kind: 'company', domain: 'acme.example' }, AT, null],
  );
});
