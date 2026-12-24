// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invitations that wait for whoever is signed in (#388): read, or gone on without, and one accepted. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptInvitation, readInvitations } from '../../../src/application/waitingInvitations.ts';
import { reporter } from '../../fixtures.ts';
import { fakeWaiting, makeWaitingInvitation } from '../../inviting.ts';

/** Omar's invitation to Acme accepted over a server that answers so: where the page went, and its reports. */
async function accepting(answers: Parameters<typeof fakeWaiting>[0]) {
  const [{ source, steps }, heard] = [fakeWaiting(answers), reporter()];
  const at = { source, reporter: heard, page: '/?new=person', go: (url: string) => steps.push(`go ${url}`) };
  const [outcome] = await Promise.allSettled([acceptInvitation(at, makeWaitingInvitation())]);
  return { outcome, steps, reports: heard.reports };
}

void test('AC3: an invitation accepted opens the first visit, at the workspace’s own address where it has one', async () => {
  const [placed, plain] = [await accepting({ url: 'https://acme.vikha.local' }), await accepting({})];
  assert.deepEqual(
    [placed.steps, plain.steps],
    [
      ['accept ws-1 for omar@acme.example', 'go https://acme.vikha.local/?new=person'],
      ['accept ws-1 for omar@acme.example', 'go /?new=person'],
    ],
  );
});

void test('AC3: an accept the server refuses is reported and rejects with its reason, and the page stays', async () => {
  const refusal = new Error('This invitation was withdrawn');
  const { outcome, steps, reports } = await accepting({ refusal });
  assert.deepEqual(outcome, { status: 'rejected', reason: refusal });
  assert.deepEqual(
    [steps, reports],
    [['accept ws-1 for omar@acme.example'], [['This invitation was withdrawn', { action: 'accept an invitation' }]]],
  );
});

void test('AC3: the invitations are read as the server lists them; when it does not, that is reported and none wait', async () => {
  const [heard, waiting] = [reporter(), [makeWaitingInvitation()]];
  const read = await readInvitations(fakeWaiting({ list: waiting }).source, heard);
  const unread = await readInvitations(fakeWaiting({ list: new Error('HTTP 502') }).source, heard);
  assert.deepEqual([read, unread, heard.reports], [waiting, [], [['HTTP 502', { action: 'read the invitations' }]]]);
});
