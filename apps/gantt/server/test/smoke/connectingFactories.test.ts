// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The factories of `test/connecting.ts`: Dana's account, its calendars, and a copy whose calendar is connected in memory. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { calendarOver, makeAccountCalendar, makeConnected, makeCalendarGrant, MemoryAccounts } from '../connecting.ts';
import { makeKeptWorkspace, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { KeptReports } from '../serving.ts';
import { makeAnswer, makeProof } from '../signingIn.ts';
import { makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

test('Dana’s account may write the team’s calendar and only read the holidays, and she connected the first', () => {
  const holidays = makeAccountCalendar({ id: 'holidays', name: 'Holidays', right: 'read' });
  const calendars = [{ id: 'team-calendar', name: 'Team time off', right: 'write' }, holidays];
  assert.deepEqual(makeCalendarGrant(), { account: makeEmail(), client: 'client-1', key: 'key-1', calendars });
  assert.deepEqual(makeConnected(), {
    ...{ account: makeEmail(), client: 'client-1', calendars },
    ...{ id: 'team-calendar', by: makeEmail() },
  });
});

test('the service in memory keeps what it was asked, and gives Dana’s account unless it fails', async () => {
  const accounts = new MemoryAccounts();
  const url = accounts.startUrl({ challenge: 'c', state: 'state-1', nonce: 'n' });
  assert.equal(url, 'https://calendars.acme.example/let-in?client=client-1&state=state-1');
  assert.deepEqual(await accounts.given(makeAnswer(), makeProof()), { ok: true, grant: makeCalendarGrant() });
  assert.deepEqual([accounts.begun.length, accounts.answered.length], [1, 1]);
  const calendar = accounts.opened('key-1', 'holidays', 'Europe/Kyiv');
  assert.deepEqual([calendar.key, await calendar.events(), accounts.opens.length], ['holidays', [], 1]);
  const change = { kind: 'remove', event: 'event-1', offs: [] } as const;
  assert.deepEqual([await calendar.change(change), accounts.changes], [true, [['holidays', change]]]);
  await assert.rejects(accounts.opened('key-1', 'gone', 'Europe/Kyiv').events(), /gone did not answer/);
  accounts.gives = new Error('no network');
  await assert.rejects(accounts.given(makeAnswer(), makeProof()), /no network/);
});

test('a copy in memory asks no service until a test gives one, and reads only the calendar kept with its key', async () => {
  const { copy, connecting } = await openKeptCopy();
  const beginner = { email: makeEmail(), rights: OWNERS_RIGHTS } as const;
  assert.equal(calendarOver(copy, new KeptReports()).begin(beginner, 'https://vikha.local/auth/calendar'), null);
  const timeOff = { calendarId: '', connected: makeConnected() };
  const settings = makeWorkspaceSettings({ timeOff });
  const kept = makeKeptWorkspace({ settings, secrets: makeWorkspaceSecrets({ calendarKey: 'key-1' }) });
  assert.deepEqual(
    [null, makeKeptWorkspace(), makeKeptWorkspace({ settings }), kept].map(
      (workspace) => connecting.sourcesOf(workspace, 'Europe/Kyiv')?.calendar.key,
    ),
    [undefined, undefined, undefined, 'team-calendar'],
  );
});
