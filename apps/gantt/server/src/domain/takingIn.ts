// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the team's calendar holds, taken into the time off kept in Vikha: an event is taken in once for each person it
 * is of (#427); what a request follows of its event later is `movedEvents.ts`.
 *
 * @remarks
 * The events already there when a calendar is first read are approved, so nobody's load changes that day; one that
 * comes later waits for a decision. An event belongs to the people its title names; one naming nobody on the chart
 * belongs to whoever put it there (their `email` in the team), and one of nobody is left alone. The same days of the
 * same person kept already are that time off, not a second one. What Vikha wrote into a calendar is taken in by none.
 *
 * A calendar does not say why somebody is away, so what comes from it is of the kind `other`, the event's title its
 * note. Part of a day keeps its hours, at most the person's working day, a fifth of their week.
 */
import { roundHalfEven, type GanttPerson, type KeptTimeOff } from '@vikha/domain';
import { MAX_HOURS, MAX_TEXT, termsProblem, type MovedTimeOff } from './keepingTimeOff.ts';
import { byId, memberByEmail, namesOf, type Team } from './team.ts';
import { isFor, type TimeOff } from './timeOff.ts';

/** When somebody is away: the days, and the hours of a part of one. */
type Away = Pick<KeptTimeOff, 'from' | 'to' | 'hours'>;

/** Working days in a week: a day's hours are a fifth of the week's. */
const WORKING_DAYS = 5;

/** An event of a calendar taken in for a person. */
export interface TakenEvent {
  readonly event: string;
  readonly person: string;
}

/** An event taken in before, and the id of the time off it became. */
export interface LinkedEvent extends TakenEvent {
  readonly off: string;
}

/** An event taken in now: the time off that begins with it, or the id of the one kept already for the same days. */
export interface TakenIn extends TakenEvent {
  readonly off: MovedTimeOff | string;
}

/**
 * What a calendar is read with: the team, the chart's people, the time off kept, what was taken in from this calendar
 * before (null: it was never read), and now to the minute.
 */
export interface Reading {
  readonly team: Team;
  readonly people: readonly GanttPerson[];
  readonly kept: readonly KeptTimeOff[];
  readonly before: readonly TakenEvent[] | null;
  readonly at: string;
}

/** Who put the event into the calendar, when they are on the chart; null for anybody else. */
function creatorOf(event: TimeOff, { team, people }: Reading): GanttPerson | null {
  const id = memberByEmail(team, event.creator);
  return people.find((person) => person.id === id) ?? null;
}

/** Who a step the calendar made is by: whoever put the event there when they are on the chart, else the person away. */
export function authorOf(event: TimeOff, person: GanttPerson, reading: Reading): string {
  return creatorOf(event, reading)?.id ?? person.id;
}

/** Whose the event is: the people its title names, else whoever put it there. */
export function ownersOf(event: TimeOff, reading: Reading): readonly GanttPerson[] {
  const members = byId(reading.team);
  const named = reading.people.filter((person) => {
    const member = members.get(person.id);
    return isFor(event, member === undefined ? [person.name] : namesOf(member));
  });
  if (named.length > 0) return named;
  const creator = creatorOf(event, reading);
  return creator === null ? [] : [creator];
}

/** The hours the event takes of the person's day; null for whole days, and for more than part of a day may take. */
export function hoursOf({ hours }: TimeOff, { norm }: GanttPerson): number | null {
  if (hours === null) return null;
  const taken = roundHalfEven(Math.min(hours, norm / WORKING_DAYS), 2);
  return taken > MAX_HOURS ? null : taken;
}

/** What the event says of the person's time off: its days, the hours of a part of a day, and its title as the note. */
export function saidBy(event: TimeOff, person: GanttPerson): Pick<KeptTimeOff, 'from' | 'to' | 'hours' | 'note'> {
  const note = event.summary.trim().slice(0, MAX_TEXT);
  return { from: event.first, to: event.last, hours: hoursOf(event, person), note };
}

/** Whether both are of the same days and the same hours. */
export function isSameTime(one: Away, other: Away): boolean {
  return one.from === other.from && one.to === other.to && one.hours === other.hours;
}

/** The time off that begins with the event: approved by nobody when it was there first, else waiting. */
function begun(event: TimeOff, person: GanttPerson, reading: Reading): MovedTimeOff {
  const isFirst = reading.before === null;
  const { at } = reading;
  return {
    off: {
      ...{ person: person.id, ...saidBy(event, person), kind: 'other', state: isFirst ? 'approved' : 'asked' },
      ...{ reason: '', asked: at.slice(0, 10), by: null, source: 'calendar' },
    },
    step: {
      ...{ at, by: authorOf(event, person, reading), action: isFirst ? 'timeOff.add' : 'timeOff.ask', comment: '' },
      kind: isFirst ? 'wasInCalendar' : 'cameFromCalendar',
      summary: isFirst ? 'Was in the team calendar already' : 'Came from the team calendar',
    },
  };
}

/** The time off of the same days of the same person, decided on well or waiting; undefined when none is kept. */
function sameKept({ off }: MovedTimeOff, kept: readonly KeptTimeOff[]): KeptTimeOff | undefined {
  return kept.find(
    (one) => one.person === off.person && (one.state === 'asked' || one.state === 'approved') && isSameTime(one, off),
  );
}

/** What of the calendar's events is not taken in yet, each for each person it is of; one Vikha could not keep is left alone. */
export function takenIn(events: readonly TimeOff[], reading: Reading): TakenIn[] {
  const keyOf = ({ event, person }: TakenEvent): string => JSON.stringify([event, person]);
  const known = new Set((reading.before ?? []).map(keyOf));
  const others = events.filter(({ wrote }) => wrote === undefined);
  return others.flatMap((event) =>
    ownersOf(event, reading).flatMap((person): TakenIn[] => {
      const of = { event: event.id, person: person.id };
      const off = begun(event, person, reading);
      if (known.has(keyOf(of)) || termsProblem(off.off) !== null) return [];
      return [{ ...of, off: sameKept(off, reading.kept)?.id ?? off }];
    }),
  );
}
