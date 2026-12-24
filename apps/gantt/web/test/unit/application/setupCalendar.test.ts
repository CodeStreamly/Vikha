// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar in the settings window (#427): shown as the server holds it, and what a save asks of the server
 * when it is connected, connected again, changed, let go or left.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TeamCalendar } from '@vikha/domain';
import type { WorkspaceSetup } from '../../../../design-system/index.d.ts';
import { calendarAfter, calendarAsked, calendarShown } from '../../../src/application/setupCalendar.ts';
import { changeOf } from '../../../src/application/setupChange.ts';
import { setupOf, unkeptParts } from '../../../src/application/setupParts.ts';
import { makeEmail } from '../../fixtures.ts';
import { makeOffered, makeTeamCalendar, makeWorkspaceView } from '../../settingUp.ts';

/** The calendar in the window as the person left it. */
type Drawn = NonNullable<WorkspaceSetup['teamCalendar']>;

/** The window's calendar over the one held, as the person left it. */
function drawn(held: TeamCalendar, over: Partial<Drawn> = {}): Drawn {
  return { on: true, ...held, calendars: [...held.calendars], ...over };
}

/** The window's calendar right after Dana's account offered its own. */
function justOffered(over: Partial<Drawn> = {}): Drawn {
  const { account, calendars } = makeOffered();
  return drawn(makeTeamCalendar({ account, syncedAt: null }), { calendars: [...calendars], ...over });
}

void test('AC1 AC5: the window shows the calendar connected, when it was read and what it lacks; none is shown as none', () => {
  const held = makeTeamCalendar({ why: 'down', unwritten: 2 });
  assert.deepEqual([calendarShown(held), calendarShown(null)], [drawn(held), null]);
});

void test('AC1: a calendar of an account let in just now is asked for as new, the held one too, as it mends the connection', () => {
  const held = makeTeamCalendar();
  const asked = { account: held.account, id: held.id, again: true };
  assert.deepEqual(
    [
      calendarAsked(justOffered(), null, held.account),
      calendarAsked(justOffered(), held, held.account),
      calendarAsked(justOffered({ id: 'holidays' }), held, held.account),
    ],
    [asked, asked, { ...asked, id: 'holidays' }],
  );
});

void test('AC1: another calendar of the account held is asked for under what the server keeps; the same one asks nothing', () => {
  const held = makeTeamCalendar();
  const { account } = held;
  assert.deepEqual(
    [calendarAsked(drawn(held, { id: 'holidays' }), held, null), calendarAsked(drawn(held), held, null)],
    [{ account, id: 'holidays', again: false }, null],
  );
});

void test('AC1: a consent is asked for once: not again after its save, nor when the person left the window without saving', () => {
  const held = makeTeamCalendar();
  assert.deepEqual(
    [calendarAsked(justOffered(), held, null), calendarAsked(drawn(held), held, held.account)],
    [null, null],
  );
});

void test('AC1: a fresh offer is told by any calendar that says how much time off it holds, not by all or by none', () => {
  const held = makeTeamCalendar();
  const [counted, plain] = [
    { id: 'team-calendar', name: 'Time off', right: 'write' as const, events: 4 },
    { id: 'holidays', name: 'Holidays', right: 'read' as const },
  ];
  assert.deepEqual(
    [
      calendarAsked(justOffered({ calendars: [counted, plain] }), held, held.account),
      calendarAsked(justOffered({ calendars: [] }), held, held.account),
    ],
    [{ account: held.account, id: held.id, again: true }, null],
  );
});

void test('AC1: what one account offered is not asked for as another’s', () => {
  const held = makeTeamCalendar();
  assert.deepEqual(calendarAsked(justOffered(), null, makeEmail('omar')), {
    account: held.account,
    id: held.id,
    again: false,
  });
});

void test('AC6: disconnected is asked for only where one is connected; none, or none chosen, asks nothing', () => {
  const held = makeTeamCalendar();
  const off = drawn(held, { on: false });
  assert.deepEqual(
    [calendarAsked(off, held, null), calendarAsked(off, null, null), calendarAsked(null, held, null)],
    ['off', null, null],
  );
  assert.deepEqual(
    [calendarAsked(undefined, held, null), calendarAsked(justOffered({ id: null }), null, held.account)],
    [null, null],
  );
});

void test('AC1, AC6: once kept, the calendar held is the one asked for, not read yet, or none', () => {
  const held = makeTeamCalendar();
  const asked = { account: held.account, id: 'holidays', again: false };
  assert.deepEqual(
    [calendarAfter(held, null), calendarAfter(held, 'off'), calendarAfter(held, asked)],
    [held, null, makeTeamCalendar({ id: 'holidays', calendars: [], syncedAt: null })],
  );
});

void test('AC1, AC6: a save that connects, changes or lets go the calendar sends it, and leaves nothing unkept', () => {
  const [none, held] = [makeWorkspaceView(), makeWorkspaceView({ teamCalendar: makeTeamCalendar() })];
  const { account } = makeTeamCalendar();
  const connecting = { ...setupOf(none, null), teamCalendar: justOffered() };
  const leaving = { ...setupOf(held, null), teamCalendar: drawn(makeTeamCalendar(), { on: false }) };
  assert.deepEqual(
    [changeOf(connecting, none, account).teamCalendar, changeOf(leaving, held).teamCalendar],
    [{ account, id: 'team-calendar', again: true }, 'off'],
  );
  assert.deepEqual([unkeptParts(connecting, none), unkeptParts(leaving, held)], [[], []]);
  assert.equal(changeOf(setupOf(held, null), held).teamCalendar, null);
});
