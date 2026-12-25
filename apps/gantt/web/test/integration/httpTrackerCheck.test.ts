// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The check of a tracker's connection over HTTP (#410): `POST /api/workspace/tracker`, its answer narrowed, its
 * refusals the person's to read.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestRefusedError } from '../../src/application/ports.ts';
import { httpWorkspaceView } from '../../src/infrastructure/httpWorkspaceView.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';
import { makeTrackerSeen } from '../settingUp.ts';

/** The account asked about, the token kept. */
const ASKED = { site: 'https://acme.example', email: makeEmail('pm'), token: null };

void test('#410 AC1: the check posts the account and gives whose it is with its projects, and nothing else', async () => {
  const s = fakeServer(200, { ...makeTrackerSeen(), more: 'x' });
  const seen = await httpWorkspaceView(s.fetchFn).seenBy(ASKED);
  assert.deepEqual([seen, s.calls], [makeTrackerSeen(), [`POST /api/workspace/tracker ${JSON.stringify(ASKED)}`]]);
});

void test('an answer that names nobody, or a project without its key or name, is an error', async () => {
  const broken = [
    { projects: [] },
    { who: 'Pat Lee' },
    { ...makeTrackerSeen(), projects: [{ key: 'ACME' }] },
    { ...makeTrackerSeen(), projects: [{ name: 'Acme Website' }] },
  ];
  const read = (answer: unknown) => httpWorkspaceView(fakeServer(200, answer).fetchFn).seenBy(ASKED);
  assert.deepEqual(await outcomesOf(broken, read), Array<string>(4).fill('HTTP 200'));
});

void test('a check the server refuses is a refusal with its reason; any other failure is an error', async () => {
  const check = (status: number) =>
    httpWorkspaceView(fakeServer(status, { error: 'The tracker did not answer' }).fetchFn).seenBy(ASKED);
  const kinds = await Promise.all(
    [400, 401, 403, 422, 500].map((status) =>
      check(status).then(
        () => 'checked',
        (error: unknown) => [error instanceof RequestRefusedError, error instanceof Error ? error.message : ''],
      ),
    ),
  );
  const why = 'The tracker did not answer';
  assert.deepEqual(kinds, [...Array<[boolean, string]>(4).fill([true, why]), [false, why]]);
});
