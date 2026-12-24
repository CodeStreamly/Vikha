// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar an account connects (#427): what a save of the settings makes of the one kept, and of what an
 * account let in just now gave.
 *
 * @remarks
 * A connection is kept whole, the calendar with the key of its account, or not at all. Letting it go forgets the key
 * and nothing else: the time off that came from the calendar stays.
 *
 * @security the account's other calendars - whoever connected the account alone chooses among them, so nobody reads a
 *   calendar of a colleague's account that the colleague did not choose
 */
import type { TeamCalendarAsked } from '@vikha/domain';
import { RefusedError } from './recording.ts';
import type { ConnectedCalendar, Workspace } from './workspace.ts';

/** What an account gave when it let Vikha in: whose it is, its calendars, and the key they are reached with. */
export interface CalendarGrant extends Pick<ConnectedCalendar, 'account' | 'client' | 'calendars'> {
  readonly key: string;
}

/** The calendar a workspace keeps connected, with its account's key. */
export interface KeptCalendar {
  readonly connected: ConnectedCalendar;
  readonly key: string;
}

/** Who saves the settings, by their email in lower case, and what the account they let in gave; null when none waits. */
interface Saver {
  readonly by: string;
  readonly given: CalendarGrant | null;
}

/** Told to a person whose save names a calendar Vikha has no key for. */
const AGAIN = "Connect the team's calendar again: what its account gave is no longer here";

/** Told to a person who chooses among the calendars of a colleague's account. */
const ANOTHERS = 'Only whoever connected the account chooses among its calendars; connect it again with your own';

/** The calendar the workspace keeps connected; null when none is, or its key is not kept. */
export function keptCalendar({ settings, secrets }: Pick<Workspace, 'settings' | 'secrets'>): KeptCalendar | null {
  const [connected, key = ''] = [settings.timeOff.connected, secrets.calendarKey];
  return connected === undefined || key === '' ? null : { connected, key };
}

/** The calendar with this id among those the account gave, connected by whoever let it in. */
function connectedNow({ id, account }: TeamCalendarAsked, { by, given }: Saver): KeptCalendar {
  if (given?.account !== account) throw new RefusedError(AGAIN);
  const { key, client, calendars } = given;
  if (!calendars.some((calendar) => calendar.id === id)) throw new RefusedError(AGAIN);
  return { connected: { account, client, calendars, id, by }, key };
}

/** Another calendar of the account connected already, chosen by whoever connected it. */
function chosenNow(kept: KeptCalendar | null, { id, account }: TeamCalendarAsked, by: string): KeptCalendar {
  if (kept?.connected.account !== account) throw new RefusedError(AGAIN);
  const { connected } = kept;
  if (connected.id === id) return kept;
  if (connected.by !== by) throw new RefusedError(ANOTHERS);
  if (!connected.calendars.some((calendar) => calendar.id === id)) throw new RefusedError(AGAIN);
  return { ...kept, connected: { ...connected, id } };
}

/** The workspace keeping this calendar connected, or none; the rest of it as held. */
function keeping(held: Workspace, kept: KeptCalendar | null): Workspace {
  const { calendarId } = held.settings.timeOff;
  const { trackerToken, timeOffAddress } = held.secrets;
  const timeOff = kept === null ? { calendarId } : { calendarId, connected: kept.connected };
  const secrets = { trackerToken, timeOffAddress, ...(kept === null ? {} : { calendarKey: kept.key }) };
  return { ...held, settings: { ...held.settings, timeOff }, secrets };
}

/**
 * The workspace with the team's calendar as this person's save asks for it; as it is when the save says nothing of it.
 *
 * @throws RefusedError when it names a calendar that was not given, or one of an account somebody else connected.
 */
export function withCalendar(held: Workspace, asked: TeamCalendarAsked | 'off' | null, saver: Saver): Workspace {
  if (asked === null) return held;
  if (asked === 'off') return keeping(held, null);
  return keeping(held, asked.again ? connectedNow(asked, saver) : chosenNow(keptCalendar(held), asked, saver.by));
}
