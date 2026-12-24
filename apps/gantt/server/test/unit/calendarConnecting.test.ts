// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting a calendar in memory (#427): begun by one person, answered once in time, offered to them alone with what
 * each calendar would begin, and forgotten after the save or half an hour.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CalendarConnecting, NO_CALENDARS, type Connector } from '../../src/application/calendarConnecting.ts';
import type { TimeOffCalendar } from '../../src/application/ports.ts';
import { CountingSecrets, StoppedMoment } from '../access.ts';
import { makeAccountCalendar, makeCalendarGrant, MemoryAccounts } from '../connecting.ts';
import { makeEmail, makeTimeOff } from '../factories.ts';
import { NOW } from '../ownSignIn.ts';
import { KeptReports } from '../serving.ts';

/** Where the tests' answers go on to. */
const BACK = 'https://vikha.local/auth/calendar';

/** Dana, connecting for Acme's workspace. */
function makeConnector(over: Partial<Connector> = {}): Connector {
  return { workspace: 'workspace-1', email: makeEmail(), ...over };
}

/** How the calendars are counted: by their events, in Kyiv. */
const COUNTING = {
  zone: 'Europe/Kyiv',
  begins: async (calendar: TimeOffCalendar): Promise<number> => (await calendar.events()).length,
};

/** The connectings of a copy, its clock, its service and its reports. */
function makeConnecting(): {
  connecting: CalendarConnecting;
  moment: StoppedMoment;
  accounts: MemoryAccounts;
  reporter: KeptReports;
} {
  const [moment, accounts, reporter] = [new StoppedMoment(NOW), new MemoryAccounts(), new KeptReports()];
  const connecting = new CalendarConnecting({ secrets: new CountingSecrets(), moment, reporter });
  return { connecting, moment, accounts, reporter };
}

test('AC1: the answer is asked for with the proof it was begun with, at the registered address', async () => {
  const { connecting, accounts } = makeConnecting();
  const { url, state } = connecting.begin(makeConnector(), accounts, BACK);
  await connecting.finish(state, { code: 'code-1' });
  assert.deepEqual(
    [new URL(url).searchParams.get('state'), accounts.returns.backOf(state), accounts.begun],
    [state, BACK, [{ challenge: 'secret-1', state, nonce: 'secret-3' }]],
  );
  assert.deepEqual(accounts.answered, [
    [
      { code: 'code-1', state, back: accounts.returns.registered() },
      { verifier: 'secret-1', state, nonce: 'secret-3' },
    ],
  ]);
});

test('AC1 AC4: the account’s calendars are offered with what each would begin, to whoever let it in and nobody else', async () => {
  const { connecting, accounts } = makeConnecting();
  accounts.holds.set('team-calendar', [makeTimeOff(), makeTimeOff({ id: 'event-2' })]);
  const { state } = connecting.begin(makeConnector(), accounts, BACK);
  assert.equal(await connecting.offered(makeConnector(), COUNTING), null);
  await connecting.finish(state, { code: 'code-1' });
  const [team, holidays] = makeCalendarGrant().calendars;
  const calendars = [
    { ...team, events: 2 },
    { ...holidays, events: 0 },
  ];
  assert.deepEqual(await connecting.offered(makeConnector(), COUNTING), {
    ok: true,
    offered: { account: makeEmail(), calendars },
  });
  const others = [makeConnector({ email: makeEmail('omar') }), makeConnector({ workspace: 'workspace-2' })];
  assert.deepEqual(await Promise.all(others.map((one) => connecting.offered(one, COUNTING))), [null, null]);
  assert.deepEqual(
    [connecting.given(makeConnector()), others.map((one) => connecting.given(one))],
    [makeCalendarGrant(), [null, null]],
  );
  assert.deepEqual(accounts.opens, [
    ['key-1', 'team-calendar', 'Europe/Kyiv'],
    ['key-1', 'holidays', 'Europe/Kyiv'],
  ]);
});

test('AC1: a calendar that does not answer is left out and reported, and with none left there is nothing to connect', async () => {
  const { connecting, accounts, reporter } = makeConnecting();
  accounts.holds.delete('team-calendar');
  const { state } = connecting.begin(makeConnector(), accounts, BACK);
  await connecting.finish(state, { code: 'code-1' });
  const left = await connecting.offered(makeConnector(), COUNTING);
  assert.deepEqual(left?.ok === true ? left.offered.calendars.map(({ id }) => id) : left, ['holidays']);
  accounts.holds.clear();
  assert.deepEqual(await connecting.offered(makeConnector(), COUNTING), NO_CALENDARS);
  assert.deepEqual(
    reporter.reports.map(([error, about]) => [String(error), about['action']]),
    [
      ['Error: team-calendar did not answer', 'look into a calendar offered'],
      ['Error: team-calendar did not answer', 'look into a calendar offered'],
      ['Error: holidays did not answer', 'look into a calendar offered'],
    ],
  );
});

test('an account that closed the door, or a service that did not answer, gives nothing, and says why', async () => {
  const { connecting, accounts, reporter } = makeConnecting();
  const cameBack = async (came: Parameters<CalendarConnecting['finish']>[1]): Promise<unknown> => {
    await connecting.finish(connecting.begin(makeConnector(), accounts, BACK).state, came);
    return connecting.offered(makeConnector(), COUNTING);
  };
  const cancelled = { ok: false, why: 'cancelled', reason: 'The account did not let Vikha in' };
  assert.deepEqual([await cameBack({ error: 'access_denied' }), await cameBack({})], [cancelled, cancelled]);
  assert.deepEqual([await cameBack({ code: 'code-1', error: 'server_error' }), accounts.answered], [cancelled, []]);
  accounts.gives = new Error('no network');
  const reason = 'The calendar service did not answer; connect the calendar again';
  assert.deepEqual(await cameBack({ code: 'code-1' }), { ok: false, why: 'failed', reason });
  assert.deepEqual(reporter.reports, [[accounts.gives, { action: "connect the team's calendar" }]]);
  assert.equal(connecting.given(makeConnector()), null);
});

test('an answer counts once, within ten minutes, and only for a state begun here', async () => {
  const { connecting, moment, accounts } = makeConnecting();
  const first = connecting.begin(makeConnector(), accounts, BACK).state;
  await connecting.finish('another state', { code: 'code-1' });
  moment.at = NOW + 600;
  await connecting.finish(first, { code: 'code-1' });
  await connecting.finish(first, { code: 'code-2' });
  const late = connecting.begin(makeConnector({ email: makeEmail('omar') }), accounts, BACK).state;
  moment.at = NOW + 1201;
  await connecting.finish(late, { code: 'code-3' });
  assert.deepEqual(
    accounts.answered.map(([{ code }]) => code),
    ['code-1'],
  );
});

test('what was given waits half an hour for the save, and no longer once saved or begun again', async () => {
  const { connecting, moment, accounts } = makeConnecting();
  const letIn = async (): Promise<void> => {
    await connecting.finish(connecting.begin(makeConnector(), accounts, BACK).state, { code: 'code-1' });
  };
  const isHeld = (): boolean => connecting.given(makeConnector()) !== null;
  await letIn();
  moment.at = NOW + 1800;
  const seen = [isHeld()];
  moment.at = NOW + 1801;
  seen.push(isHeld());
  await letIn();
  connecting.forget(makeConnector());
  seen.push(isHeld());
  await letIn();
  connecting.begin(makeConnector(), accounts, BACK);
  assert.deepEqual([...seen, isHeld()], [true, false, false, false]);
});

test('a calendar offered keeps the name and the right its account has in it', async () => {
  const { connecting, accounts } = makeConnecting();
  const calendars = [makeAccountCalendar({ id: 'holidays', name: 'Acme holidays', right: 'read' })];
  accounts.gives = { ok: true, grant: makeCalendarGrant({ calendars }) };
  await connecting.finish(connecting.begin(makeConnector(), accounts, BACK).state, { code: 'code-1' });
  const found = await connecting.offered(makeConnector(), COUNTING);
  assert.deepEqual(found?.ok === true ? found.offered.calendars : found, [
    { id: 'holidays', name: 'Acme holidays', right: 'read', events: 0 },
  ]);
});
