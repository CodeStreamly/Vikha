// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The calendar a workspace keeps connected (#427), as it is reached: with its account's key, through the service the
 * copy has at each call, and written only when its account may write it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { connectedCalendar } from '../../src/application/connectedCalendar.ts';
import type { CalendarAccounts, TimeOffCalendar } from '../../src/application/ports.ts';
import type { EventChange } from '../../src/domain/shownTimeOff.ts';
import { makeAccountCalendar, makeConnected, MemoryAccounts } from '../connecting.ts';
import { makeTimeOff } from '../factories.ts';

/** An event that goes. */
const GONE: EventChange = { kind: 'remove', event: 'event-1', offs: [] };

/** What a person is told when the copy's client is not the one the calendar was connected with. */
const AGAIN = { message: 'the copy no longer has the sign-in client it was connected with; connect it again' };

/** The calendar Dana connected, reached through the service these give at each call. */
function reached(accounts: () => CalendarAccounts | null, over = {}): Required<TimeOffCalendar> {
  return connectedCalendar({ connected: makeConnected(over), key: 'key-1' }, accounts, 'Europe/Kyiv');
}

test('AC1: it is read and written with its account’s key, opened once', async () => {
  const accounts = new MemoryAccounts();
  accounts.holds.set('team-calendar', [makeTimeOff()]);
  const calendar = reached(() => accounts);
  assert.deepEqual([calendar.key, await calendar.events()], ['team-calendar', [makeTimeOff()]]);
  assert.deepEqual([await calendar.change(GONE), accounts.changes], [true, [['team-calendar', GONE]]]);
  assert.deepEqual(accounts.opens, [['key-1', 'team-calendar', 'Europe/Kyiv']]);
});

test('AC1: it is opened again once the copy’s client was entered again, and not with another client', async () => {
  const [first, entered, another] = [new MemoryAccounts(), new MemoryAccounts(), new MemoryAccounts('client-2')];
  const services = [first, entered, another, null, null];
  const calendar = reached(() => services.shift() ?? null);
  await calendar.events();
  await calendar.events();
  assert.deepEqual([first.opens.length, entered.opens.length], [1, 1]);
  await assert.rejects(calendar.events(), AGAIN);
  await assert.rejects(calendar.events(), AGAIN);
  await assert.rejects(calendar.change(GONE), AGAIN);
  assert.deepEqual(another.opens, []);
});

test('AC5: one its account may only read refuses each change without being asked', async () => {
  const accounts = new MemoryAccounts();
  const read = makeAccountCalendar({ right: 'read' });
  const others = [
    reached(() => accounts, { calendars: [read, makeAccountCalendar({ id: 'own' })] }),
    reached(() => accounts, { calendars: [] }),
  ];
  assert.deepEqual(await Promise.all(others.map((calendar) => calendar.change(GONE))), [false, false]);
  assert.deepEqual([accounts.changes, accounts.opens], [[], []]);
});
