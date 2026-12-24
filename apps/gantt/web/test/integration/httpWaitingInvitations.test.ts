// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for a browser's accounts over HTTP (#388): the list read from `GET /api/invitations`, one
 * accepted through `POST /api/invitations/accept-open`, each answer narrowed and any other refused with the server's
 * reason or its status.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpWaitingInvitations } from '../../src/infrastructure/httpWaitingInvitations.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';
import { makeWaitingInvitation } from '../inviting.ts';
import { makeIcon } from '../settingUp.ts';

/** The server's answer to an accept: the workspace opened, by its id and name. */
const OPENED = { workspace: { id: 'ws-1', name: 'Acme' } };

void test('AC3: the list is GET /api/invitations, each with its workspace, the icon, who invited and the address', async () => {
  const invitations = [makeWaitingInvitation(), makeWaitingInvitation({ logo: makeIcon(), email: makeEmail() })];
  const s = fakeServer(200, { invitations });
  assert.deepEqual(await httpWaitingInvitations(s.fetchFn).list(), invitations);
  assert.deepEqual(s.calls, ['GET /api/invitations']);
});

void test('AC3: a list with an invitation in another shape is refused whole, as one the server does not give is', async () => {
  const wrong = [{ workspace: { id: 'ws-1' } }, { logo: 7 }, { by: null }, { email: undefined }];
  const rows = wrong.map((part) => ({
    invitations: [makeWaitingInvitation(), { ...makeWaitingInvitation(), ...part }],
  }));
  const read = (body: unknown): Promise<unknown> => httpWaitingInvitations(fakeServer(200, body).fetchFn).list();
  assert.deepEqual(await outcomesOf([...rows, {}], read), Array<string>(5).fill('HTTP 200'));
  const nobody = fakeServer(401, { error: 'Sign in first' });
  await assert.rejects(httpWaitingInvitations(nobody.fetchFn).list(), { message: 'Sign in first' });
});

void test('AC3: an accept sends the workspace and the address, and gives the address the workspace opens at', async () => {
  const [placed, plain] = [fakeServer(200, { ...OPENED, url: 'https://acme.vikha.local' }), fakeServer(200, OPENED)];
  const accept = ({ fetchFn }: typeof placed): Promise<string | null> =>
    httpWaitingInvitations(fetchFn).accept(makeWaitingInvitation());
  assert.deepEqual([await accept(placed), await accept(plain)], ['https://acme.vikha.local', null]);
  assert.deepEqual(placed.calls, [
    'POST /api/invitations/accept-open {"workspace":"ws-1","email":"omar@acme.example"}',
  ]);
});

void test('AC3: an accept refused rejects with the server’s reason, and one that names no workspace or no safe address too', async () => {
  const used = fakeServer(410, { error: 'This invitation was used already', reason: 'used' });
  await assert.rejects(httpWaitingInvitations(used.fetchFn).accept(makeWaitingInvitation()), {
    message: 'This invitation was used already',
  });
  const answers = [{}, { ...OPENED, url: 'http://acme.vikha.local' }, { ...OPENED, url: 7 }];
  const accept = (body: unknown): Promise<unknown> =>
    httpWaitingInvitations(fakeServer(200, body).fetchFn).accept(makeWaitingInvitation());
  assert.deepEqual(await outcomesOf(answers, accept), Array<string>(3).fill('HTTP 200'));
});
