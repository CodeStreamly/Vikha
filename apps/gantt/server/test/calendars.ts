// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the team's calendar (#427): a calendar that holds these events, one Vikha writes into, what a workspace
 * took in from it, in memory, and what a reading of it knows.
 *
 * @remarks
 * Dana (`dev-1`) is also called Danka; Pat (`pm-1`) works 20 hours a week; both have an address. Now is 14:05 on 3 Dec
 * 2026. The defaults are pinned by `test/smoke/calendarFactories.test.ts`.
 */
import type { CalendarSources } from '../src/application/calendarReading.ts';
import type {
  CalendarReadAt,
  CalendarTaken,
  ErrorReporter,
  TakenEventsStore,
  TimeOffCalendar,
} from '../src/application/ports.ts';
import type { AwayEvent, EventChange } from '../src/domain/shownTimeOff.ts';
import type { Reading, TakenIn } from '../src/domain/takingIn.ts';
import type { Team } from '../src/domain/team.ts';
import type { TimeOff } from '../src/domain/timeOff.ts';
import { StoppedMoment } from './access.ts';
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

/** A calendar read at this minute, and at this moment: that of the minute in UTC unless given. */
export function readAt(at = '2026-12-03T14:05', moment = Date.parse(`${at}Z`) / 1000): CalendarReadAt {
  return { at, moment };
}

/** The team's calendar, holding these events. */
export function makeCalendar(...events: readonly TimeOff[]): TimeOffCalendar {
  return { key: 'team-calendar', events: () => Promise.resolve(events) };
}

/** The event a calendar in memory keeps for what Vikha writes. */
function writtenEvent({ off, title, first, last }: AwayEvent): TimeOff {
  return { id: `of ${off}`, summary: title, creator: '', first, last, hours: null, wrote: off };
}

/** The team's calendar in memory, which Vikha writes into. */
export class MemoryCalendar implements Required<TimeOffCalendar> {
  readonly key = 'team-calendar';
  /** The events it holds. */
  holds: readonly TimeOff[];
  /** Each change it was asked for. */
  readonly asked: EventChange[] = [];
  /** What it does when asked for a change: makes it, refuses it, or does not answer. */
  onChange: 'makes' | 'refuses' | 'silent' = 'makes';
  /** Whether it answers a reading. */
  isDown = false;

  /** Holding these events. */
  constructor(...events: readonly TimeOff[]) {
    this.holds = events;
  }

  /** The events it holds now. */
  events(): Promise<readonly TimeOff[]> {
    return this.isDown ? Promise.reject(new Error('it did not answer')) : Promise.resolve(this.holds);
  }

  /** Make the change, refuse it or not answer. */
  change(change: EventChange): Promise<boolean> {
    this.asked.push(change);
    if (this.onChange === 'silent') return Promise.reject(new Error('it stopped answering'));
    if (this.onChange === 'makes') this.holds = this.#changed(change);
    return Promise.resolve(this.onChange === 'makes');
  }

  /** Its events after the change. */
  #changed(change: EventChange): TimeOff[] {
    if (change.kind === 'remove') return this.holds.filter(({ id }) => id !== change.event);
    return [...this.holds.filter(({ wrote }) => wrote !== change.away.off), writtenEvent(change.away)];
  }
}

/** What was taken in, in memory: the time off that begins with an event is added to the store beside it. */
export class MemoryTakenEvents implements TakenEventsStore {
  /** What was taken in from each calendar read, by its key. */
  readonly read = new Map<string, CalendarTaken>();
  readonly #timeOff: MemoryTimeOff;

  /** Over this time off. */
  constructor(timeOff: MemoryTimeOff) {
    this.#timeOff = timeOff;
  }

  /** What was taken in from the calendar; null when it was never read. */
  taken(calendar: string): Promise<CalendarTaken | null> {
    return Promise.resolve(this.read.get(calendar) ?? null);
  }

  /** Keep what was taken in, and the time off that begins with it, unless a later reading was kept. */
  async take(calendar: string, found: readonly TakenIn[], { at, moment }: CalendarReadAt): Promise<void> {
    if (moment < (this.read.get(calendar)?.moment ?? 0)) return;
    const events = [...(this.read.get(calendar)?.events ?? [])];
    for (const { event, person, off } of found) {
      events.push({ event, person, off: typeof off === 'string' ? off : (await this.#timeOff.add(off)).id });
    }
    this.read.set(calendar, { at, moment, events });
  }
}

/** Fails the test at a failure it did not say it expects, by a reporter of its own. */
const UNEXPECTED: ErrorReporter = {
  report: (error) => {
    throw new Error('nothing was to fail', { cause: error });
  },
};

/** A workspace's calendar, never read, with the time off kept in memory; nothing is expected to fail apart from a reading. */
export function makeCalendarSources(calendar: TimeOffCalendar, timeOff = new MemoryTimeOff()): CalendarSources {
  const taken = new MemoryTakenEvents(timeOff);
  return { calendar, taken, timeOff, moment: new StoppedMoment(), reporter: UNEXPECTED };
}
