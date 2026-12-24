// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar in a save of the settings (#427): connected with what an account has just given, another of its
 * calendars chosen by whoever connected it, let go with its key, or left as it is.
 */
import assert from 'node:assert/strict';
import type { TeamCalendarAsked } from '@vikha/domain';
import { test } from 'vitest';
import { keptCalendar, withCalendar, type CalendarGrant } from '../../src/domain/connectedCalendar.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeConnected, makeCalendarGrant } from '../connecting.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** Acme's workspace with Dana's calendar connected, under this key. */
function makeConnectedWorkspace(key = 'key-1'): Workspace {
  const timeOff = { calendarId: '', connected: makeConnected() };
  const secrets = makeWorkspaceSecrets({ calendarKey: key });
  return makeKeptWorkspace({ settings: makeWorkspaceSettings({ timeOff }), secrets });
}

/** A save by Dana, or by another, with nothing given. */
function saver(by = makeEmail(), given: CalendarGrant | null = null): Parameters<typeof withCalendar>[2] {
  return { by, given };
}

/** The team calendar of Dana's account, kept as it is unless a test says. */
function asking(over: Partial<TeamCalendarAsked> = {}): TeamCalendarAsked {
  return { account: makeEmail(), id: 'team-calendar', again: false, ...over };
}

/** Refused as a calendar whose key is not here. */
const AGAIN = {
  name: 'RefusedError',
  message: "Connect the team's calendar again: what its account gave is no longer here",
};

test('AC1: what an account has just given is kept: the chosen calendar, the account’s others, who connected it, its key', () => {
  const held = makeKeptWorkspace();
  const saved = withCalendar(
    held,
    asking({ id: 'holidays', again: true }),
    saver(makeEmail('omar'), makeCalendarGrant()),
  );
  const connected = makeConnected({ id: 'holidays', by: makeEmail('omar') });
  assert.deepEqual(keptCalendar(saved), { connected, key: 'key-1' });
  assert.deepEqual(
    [saved.settings.timeOff.calendarId, saved.secrets.trackerToken],
    [held.settings.timeOff.calendarId, held.secrets.trackerToken],
  );
});

test('AC1: the same account let in again takes the new key in place of the old', () => {
  const again = withCalendar(
    makeConnectedWorkspace(),
    asking({ again: true }),
    saver(makeEmail(), makeCalendarGrant({ key: 'key-2' })),
  );
  assert.deepEqual(keptCalendar(again), { connected: makeConnected(), key: 'key-2' });
});

test('AC1: a calendar let in for nobody, by another account, or not among its calendars, is refused', () => {
  const [held, given] = [makeKeptWorkspace(), makeCalendarGrant()];
  const asked = asking({ again: true });
  assert.throws(() => withCalendar(held, asked, saver()), AGAIN);
  assert.throws(() => withCalendar(held, { ...asked, account: makeEmail('omar') }, saver(makeEmail(), given)), AGAIN);
  assert.throws(() => withCalendar(held, { ...asked, id: 'private' }, saver(makeEmail(), given)), AGAIN);
  assert.throws(() => withCalendar(held, asking(), saver(makeEmail(), given)), AGAIN);
});

test('AC1: whoever connected the account chooses another of its calendars, under the same key', () => {
  const chosen = withCalendar(makeConnectedWorkspace(), asking({ id: 'holidays' }), saver());
  assert.deepEqual(keptCalendar(chosen), { connected: makeConnected({ id: 'holidays' }), key: 'key-1' });
  assert.throws(() => withCalendar(makeConnectedWorkspace(), asking({ id: 'private' }), saver()), AGAIN);
  assert.throws(() => withCalendar(makeConnectedWorkspace(), asking({ account: makeEmail('omar') }), saver()), AGAIN);
});

test('AC1: somebody else saves the calendar as it is, and may not choose another of a colleague’s account', () => {
  const [held, omar] = [makeConnectedWorkspace(), saver(makeEmail('omar'))];
  assert.deepEqual(withCalendar(held, asking(), omar), held);
  assert.throws(() => withCalendar(held, asking({ id: 'holidays' }), omar), {
    name: 'RefusedError',
    message: 'Only whoever connected the account chooses among its calendars; connect it again with your own',
  });
});

test('AC6: a calendar let go leaves no trace of the account or its key, and a save that says nothing leaves it', () => {
  const held = makeConnectedWorkspace();
  const { settings, secrets } = withCalendar(held, 'off', saver(makeEmail('omar')));
  assert.deepEqual([settings.timeOff, secrets], [{ calendarId: '' }, makeWorkspaceSecrets()]);
  assert.equal(withCalendar(held, null, saver()), held);
});

test('a calendar whose key is not kept counts as none', () => {
  assert.deepEqual([keptCalendar(makeConnectedWorkspace('')), keptCalendar(makeKeptWorkspace())], [null, null]);
});
