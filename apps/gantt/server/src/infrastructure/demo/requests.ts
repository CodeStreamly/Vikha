// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time off the studio's people ask for on the day the demo is made: one that waits for the PM, a few hours of a day
 * approved, and one declined with its reason, each in a week the person is not away in already.
 */
import type { DemoRequest } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import type { TimeOffSent } from '../../domain/keepingTimeOff.ts';
import { mondayFrom } from './calendar.ts';
import { timeOffUntil } from './people.ts';

/** The days from one Monday to the next. */
const WEEK = 7;

/** From a Monday to the Friday of its week. */
const TO_FRIDAY = 4;

/**
 * The first Monday, this many days past the day at least, of a week the person is not away in: nobody of the studio
 * leaves again within weeks of coming back, so it is this one or the Monday after the time off begun by then.
 */
function freeMonday(person: string, day: string, after: number): string {
  const monday = mondayFrom(addDays(day, after));
  const away = timeOffUntil(monday).filter((one) => one.person === person);
  return [monday, ...away.map(({ to }) => mondayFrom(to))].toSorted().reduceRight((latest) => latest);
}

/** The working week that starts on this Monday, whole. */
function weekFrom(monday: string): Pick<TimeOffSent, 'from' | 'to' | 'hours'> {
  return { from: monday, to: addDays(monday, TO_FRIDAY), hours: null };
}

/** What the studio's people ask for on this day. */
export function studioRequests(day: string): readonly DemoRequest[] {
  const [trip, dentist, course] = [
    freeMonday('acct-omar', day, 2 * WEEK),
    freeMonday('acct-lee', day, 1),
    freeMonday('acct-theo', day, WEEK),
  ];
  const visit = addDays(dentist, 2);
  const refusal = 'We ship that week: any week after it suits';
  return [
    {
      off: { person: 'acct-omar', ...weekFrom(trip), kind: 'leave', note: 'A trip to the sea', reason: '' },
      decided: null,
    },
    {
      off: { person: 'acct-lee', from: visit, to: visit, hours: 3, kind: 'sick', note: 'Dentist', reason: '' },
      decided: 'approved',
    },
    {
      off: { person: 'acct-theo', ...weekFrom(course), kind: 'other', note: 'A course', reason: refusal },
      decided: 'declined',
    },
  ];
}
