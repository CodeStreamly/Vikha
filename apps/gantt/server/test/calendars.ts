// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the team's calendar (#427): a calendar that holds these events, what a workspace took in from it, in
 * memory, and what a reading of it knows.
 *
 * @remarks
 * Dana (`dev-1`) is also called Danka; Pat (`pm-1`) works 20 hours a week; both have an address. Now is 14:05 on 3 Dec
 * 2026. The defaults are pinned by `test/smoke/calendarFactories.test.ts`.
 */
import type { CalendarSources } from '../src/application/calendarReading.ts';
import type { TakenEventsStore, TimeOffCalendar } from '../src/application/ports.ts';
import type { Reading, TakenEvent, TakenIn } from '../src/domain/takingIn.ts';
import type { Team } from '../src/domain/team.ts';
import type { TimeOff } from '../src/domain/timeOff.ts';
import { makeEmail, makeMember } from './factories.ts';
import { MemoryTimeOff } from './timeOff.ts';

/** Dana and Pat, with their addresses. */
export function makeCalendarTeam(): Team {
  const dana = makeMember({ aliases: ['Danka'], email: makeEmail() });
  const pat = makeMember({ id: 'pm-1', name: 'Pat', weekHours: 20, email: makeEmail('pat') });
  return { timezone: 'Europe/Kyiv', members: [dana, pat] };
}

/** A calendar read before with nothing taken in from it, for Dana and Pat, no time off kept. */
export function makeReading(over: Partial<Reading> = {}): Reading {
  const team = makeCalendarTeam();
  const people = team.members.map(({ id, name, weekHours }) => ({
    id,
    name,
    short: name.slice(0, 1),
    norm: weekHours,
  }));
  return { team, people, kept: [], before: [], at: '2026-12-03T14:05', ...over };
}

/** The team's calendar, holding these events. */
export function makeCalendar(...events: readonly TimeOff[]): TimeOffCalendar {
  return { key: 'team-calendar', events: () => Promise.resolve(events) };
}

/** What was taken in, in memory: the time off that begins with an event is added to the store beside it. */
export class MemoryTakenEvents implements TakenEventsStore {
  /** What was taken in from each calendar read, by its key. */
  readonly read = new Map<string, readonly TakenEvent[]>();
  readonly #timeOff: MemoryTimeOff;

  /** Over this time off. */
  constructor(timeOff: MemoryTimeOff) {
    this.#timeOff = timeOff;
  }

  /** What was taken in from the calendar; null when it was never read. */
  taken(calendar: string): Promise<readonly TakenEvent[] | null> {
    return Promise.resolve(this.read.get(calendar) ?? null);
  }

  /** Keep what was taken in, and the time off that begins with it. */
  async take(calendar: string, found: readonly TakenIn[]): Promise<void> {
    for (const { off } of found) if (typeof off !== 'string') await this.#timeOff.add(off);
    const events = found.map(({ event, person }) => ({ event, person }));
    this.read.set(calendar, [...(this.read.get(calendar) ?? []), ...events]);
  }
}

/** A workspace's calendar, never read, with the time off kept in memory. */
export function makeCalendarSources(calendar: TimeOffCalendar, timeOff = new MemoryTimeOff()): CalendarSources {
  return { calendar, taken: new MemoryTakenEvents(timeOff), timeOff };
}
