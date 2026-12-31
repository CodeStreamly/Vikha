// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The exchange with the team's calendar (#427): it is read, and made to show the time off kept in Vikha
 * (`domain/shownTimeOff.ts`), one step after another.
 *
 * @remarks
 * Whoever saves time off or reads the plan never waits for the calendar to be written. Each writing reads the calendar
 * again first, so it never works on events another one changed. A change the calendar refuses is passed over; once the
 * calendar stops answering, the rest waits for the next exchange, and the settings say how much is not written. A
 * calendar nothing was taken in from yet is not written: which of its events are of time off kept is not known. The
 * time off of the example a workspace starts from is never written: its people are invented, and it goes with them.
 */
import { Serial, type GanttPerson, type KeptTimeOff, type TeamCalendar } from '@vikha/domain';
import { changedSince, changesFor, countOf, type EventChange } from '../domain/shownTimeOff.ts';
import { readCalendar, type CalendarRead, type CalendarSources } from './calendarReading.ts';
import { isOfExample } from './exampleReasons.ts';
import type { Clock } from './ports.ts';

/** How the exchange stands: when the calendar last answered, why it does not now, how much of the time off it lacks. */
export type CalendarState = Pick<TeamCalendar, 'syncedAt' | 'why' | 'unwritten'>;

/** What came of writing: how much time off was not written, and whether the calendar stopped answering. */
interface Written {
  readonly unwritten: number;
  readonly isDown: boolean;
}

/** What went on when a writing failed. */
const WRITING = { action: "write into the team's calendar" };

/** The exchange with one calendar. */
export class CalendarExchange {
  readonly #from: CalendarSources;
  readonly #clock: Clock;
  readonly #line = new Serial();
  #state: CalendarState | null = null;

  /** With this calendar, timed by this clock; nothing is read yet. */
  constructor(from: CalendarSources, clock: Clock) {
    this.#from = from;
    this.#clock = clock;
  }

  /** What the calendar holds now. */
  read(): Promise<CalendarRead> {
    return this.#line.run(() => this.#read());
  }

  /** How the exchange stands; read now when it was not yet. */
  async state(): Promise<CalendarState | null> {
    if (this.#state === null) await this.read();
    return this.#state;
  }

  /** Make the calendar show the time off kept, these people named as the plan names them; never fails. */
  async write(people: readonly GanttPerson[]): Promise<void> {
    if (this.#from.calendar.change === undefined) return;
    try {
      await this.#line.run(() => this.#write(people));
    } catch (error: unknown) {
      this.#from.reporter.report(error, WRITING);
    }
  }

  /** Read the calendar, how that went kept. */
  async #read(): Promise<CalendarRead> {
    const { calendar, moment } = this.#from;
    const read = await readCalendar(calendar, { at: this.#clock.minute(), moment: moment.seconds() });
    this.#state = read.events === null ? await this.#down() : this.#standing(this.#state?.unwritten ?? 0);
    return read;
  }

  /** The calendar answered now, and lacks this much of the time off. */
  #standing(unwritten: number, why: CalendarState['why'] = null): CalendarState {
    return { syncedAt: this.#clock.minute(), why, unwritten };
  }

  /** The calendar does not answer: when it last did, and how much time off changed since. */
  async #down(): Promise<CalendarState> {
    const { calendar, taken } = this.#from;
    const syncedAt = this.#state?.syncedAt ?? (await taken.taken(calendar.key))?.at ?? null;
    const isWritten = calendar.change !== undefined;
    const unwritten = isWritten ? changedSince(await this.#kept(), syncedAt, this.#clock.today()) : 0;
    return { syncedAt, why: 'down', unwritten };
  }

  /** The time off the calendar is to show. */
  async #kept(): Promise<KeptTimeOff[]> {
    return (await this.#from.timeOff.all()).filter((off) => !isOfExample(off));
  }

  /** Read the calendar and change in it what differs from the time off kept. */
  async #write(people: readonly GanttPerson[]): Promise<void> {
    const { calendar, taken } = this.#from;
    const { events } = await this.#read();
    const known = await taken.taken(calendar.key);
    if (events === null || known === null) return;
    const kept = await this.#kept();
    const changes = changesFor({ events, links: known.events, kept, people, today: this.#clock.today() });
    const { unwritten, isDown } = await this.#made(changes);
    this.#state = this.#standing(unwritten, isDown ? 'down' : null);
  }

  /** Make these changes in turn, until the calendar stops answering. */
  async #made(changes: readonly EventChange[]): Promise<Written> {
    const left: EventChange[] = [];
    for (const [place, change] of changes.entries()) {
      try {
        if (!(await this.#from.calendar.change?.(change))) left.push(change);
      } catch (error: unknown) {
        this.#from.reporter.report(error, WRITING);
        return { unwritten: countOf([...left, ...changes.slice(place)]), isDown: true };
      }
    }
    return { unwritten: countOf(left), isDown: false };
  }
}
