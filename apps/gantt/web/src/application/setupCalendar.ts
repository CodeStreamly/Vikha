// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar (#427) in the workspace's settings window: as the window shows the one connected, and what a
 * saved setup asks of the server.
 */
import type { TeamCalendar, TeamCalendarAsked } from '@vikha/domain';
import type { WorkspaceSetup } from '../../../design-system/index.d.ts';

/** The calendar as the window holds it. */
type SetupCalendar = WorkspaceSetup['teamCalendar'];

/** The connected calendar as the window shows it; none when none is connected. */
export function calendarShown(held: TeamCalendar | null): NonNullable<SetupCalendar> | null {
  return held === null ? null : { on: true, ...held, calendars: [...held.calendars] };
}

/** Which calendar of which account a setup has connected, all that a save of it can change; null when none. */
export function calendarChosen(set: SetupCalendar): Pick<NonNullable<SetupCalendar>, 'account' | 'id'> | null {
  return set?.on === true ? { account: set.account, id: set.id } : null;
}

/** A connected calendar as the window holds it, and the account let in since the last save; null when none was. */
interface Connected {
  readonly set: NonNullable<SetupCalendar>;
  readonly letIn: string | null;
}

/** Whether the calendars are what the account let in just now offered: only those say how much time off they hold. */
function isJustOffered({ set, letIn }: Connected): boolean {
  return set.account === letIn && set.calendars.some(({ events }) => events !== undefined);
}

/** What a connected calendar asks over the one held; null when it is that one and nothing was let in again. */
function chosenOver(held: TeamCalendar | null, connected: Connected): TeamCalendarAsked | null {
  const { account, id } = connected.set;
  if (id === null) return null;
  const [isAgain, isHeld] = [isJustOffered(connected), held?.account === account && held.id === id];
  return isHeld && !isAgain ? null : { account, id, again: isAgain };
}

/**
 * What a setup asks of the team's calendar over the one held: another calendar, `off` to let it go, null when nothing.
 *
 * @remarks
 * What an account let in since the last save (`letIn`) offered is asked for though it is the one held: what it gave now
 * takes the place of what the server keeps, which is how a calendar that stopped answering is mended.
 */
export function calendarAsked(
  set: SetupCalendar,
  held: TeamCalendar | null,
  letIn: string | null,
): TeamCalendarAsked | 'off' | null {
  if (set?.on === true) return chosenOver(held, { set, letIn });
  return set?.on === false && held !== null ? 'off' : null;
}

/** The calendar held once the server keeps what was asked; what it reads of it then is not known yet. */
export function calendarAfter(held: TeamCalendar | null, asked: TeamCalendarAsked | 'off' | null): TeamCalendar | null {
  if (asked === null) return held;
  if (asked === 'off') return null;
  return { account: asked.account, id: asked.id, calendars: [], syncedAt: null, why: null, unwritten: 0 };
}
