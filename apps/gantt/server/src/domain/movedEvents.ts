// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What becomes of the requests taken in from the team's calendar when their events are moved or deleted in it (#427).
 *
 * @remarks
 * Only a request that still waits follows its event: it takes the days and the hours the event is moved to, and it is
 * withdrawn once the event is gone or is the person's no more. What was decided on is never changed by the calendar. A
 * request whose days have all passed is left to whoever decides, since a calendar may stop listing old events and that
 * is no deletion. Days put into the calendar twice are one request: it stands while either event says its days, and goes
 * with the last of them.
 */
import type { GanttPerson, KeptTimeOff } from '@vikha/domain';
import { termsOf, termsProblem, type MovedTimeOff, type TimeOffStep } from './keepingTimeOff.ts';
import { authorOf, isSameTime, ownersOf, saidBy, type LinkedEvent, type Reading } from './takingIn.ts';
import type { TimeOff } from './timeOff.ts';

/** A request its events change: its id, the length of the history it was read with, and what it becomes. */
export interface MovedRequest {
  readonly id: string;
  readonly seen: number;
  readonly became: MovedTimeOff;
}

/** A waiting request, whose it is, and those of its events that are still in the calendar and still theirs. */
interface Request {
  readonly held: KeptTimeOff;
  readonly person: GanttPerson;
  readonly events: readonly TimeOff[];
}

/** The time off without its id and its history. */
function offOf(held: KeptTimeOff): MovedTimeOff['off'] {
  const { person, from, to, hours, kind, note, state, reason, asked, by, source } = held;
  return { person, from, to, hours, kind, note, state, reason, asked, by, source };
}

/** The request withdrawn, its events gone; null when its days have passed. */
function withdrawn(held: KeptTimeOff, at: string): MovedTimeOff | null {
  if (held.to < at.slice(0, 10)) return null;
  const step: TimeOffStep = {
    ...{ at, by: held.person, action: 'timeOff.withdraw', kind: 'deletedInCalendar', comment: '' },
    summary: 'Deleted from the team calendar',
  };
  return { off: { ...offOf(held), state: 'withdrawn' }, step };
}

/** The request at the time its event was moved to; null when an event says its time still, or none one Vikha can keep. */
function moved({ held, person, events }: Request, reading: Reading): MovedTimeOff | null {
  const said = events.map((event) => ({ event, terms: saidBy(event, person) }));
  if (said.some(({ terms }) => isSameTime(terms, held))) return null;
  const found = said.find(({ terms }) => termsProblem({ ...terms, person: person.id }) === null);
  if (found === undefined) return null;
  const { event, terms } = found;
  const step: TimeOffStep = {
    ...{ at: reading.at, by: authorOf(event, person, reading), action: 'timeOff.edit', kind: 'movedInCalendar' },
    ...{ summary: 'Moved in the team calendar', comment: '', before: termsOf(held) },
  };
  return { off: { ...offOf(held), ...terms }, step };
}

/** What becomes of the requests kept, now that the calendar they came from by these links holds these events. */
export function requestsMoved(
  events: readonly TimeOff[],
  links: readonly LinkedEvent[],
  reading: Reading,
): MovedRequest[] {
  const linked = Map.groupBy(links, ({ off }) => off);
  return reading.kept.flatMap((held) => {
    const own = linked.get(held.id);
    const person = reading.people.find(({ id }) => id === held.person);
    if (held.source === null || held.state !== 'asked' || own === undefined || person === undefined) return [];
    const ids = new Set(own.map(({ event }) => event));
    const theirs = events.filter((event) => ids.has(event.id) && ownersOf(event, reading).includes(person));
    const became = theirs.length === 0 ? withdrawn(held, reading.at) : moved({ held, person, events: theirs }, reading);
    return became === null ? [] : [{ id: held.id, seen: held.log.length, became }];
  });
}
