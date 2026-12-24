// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting a calendar to the workspace a copy holds (#427): what the account gave waits there for its person, and
 * goes to no other workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { calendarOver, makeCalendarGrant, MemoryAccounts } from '../connecting.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { KeptReports } from '../serving.ts';

test('what an account gave waits for its person until the workspace is deleted, then is offered to nobody', async () => {
  const { copy, connecting } = await openKeptCopy();
  const accounts = new MemoryAccounts();
  connecting.accounts = () => accounts;
  const calendar = calendarOver(copy, new KeptReports());
  const began = calendar.begin({ email: makeEmail(), projects: 'all' }, 'https://vikha.local/auth/calendar');
  await calendar.finish(began?.state ?? '', { code: 'code-1' });
  const waiting = calendar.given(makeEmail());
  await copy.remove({ by: 'copy key', name: 'Acme' });
  assert.deepEqual(
    [waiting, calendar.given(makeEmail()), await calendar.offered(makeEmail())],
    [makeCalendarGrant(), null, null],
  );
});

test('what an account gave waits for its person however their address is written, and for nobody of a similar one', async () => {
  const { copy, connecting } = await openKeptCopy();
  const accounts = new MemoryAccounts();
  connecting.accounts = () => accounts;
  const calendar = calendarOver(copy, new KeptReports());
  const began = calendar.begin({ email: makeEmail('Strasse'), projects: 'all' }, 'https://vikha.local/auth/calendar');
  await calendar.finish(began?.state ?? '', { code: 'code-1' });
  assert.deepEqual(
    ['strasse', 'stra\u00dfe'].map((name) => calendar.given(makeEmail(name))),
    [makeCalendarGrant(), null],
  );
});
