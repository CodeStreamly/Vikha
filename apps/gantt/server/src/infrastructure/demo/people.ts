// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's people and their time off: each takes a week or two every four months, their turns spread over
 * the year, from the studio's first month on.
 *
 * @remarks
 * A person's time off in a month comes from that month's seed alone, so the past never changes as more months are
 * shown.
 */
import type { TeamToml } from '../../domain/team.ts';
import { addDays } from '../../domain/days.ts';
import { monthOf, monthStart, mondayFrom } from './calendar.ts';
import { SEEDS, seeded } from './random.ts';
import { studioFile } from './sources.ts';

/** A person's time off, first and last day. */
export interface DemoAway {
  readonly person: string;
  /** The person's weekly hours; null for the PM's seat, which has no norm of its own. */
  readonly weekHours: number | null;
  readonly from: string;
  readonly to: string;
}

/** Every how many months a person takes time off. */
const EVERY = 4;

/** The time off a person, the `index`th of the team, takes in this month; null in a month that is not their turn. */
function awayIn(month: number, index: number, person: Pick<DemoAway, 'person' | 'weekHours'>): DemoAway | null {
  if ((month + index) % EVERY !== EVERY - 1) return null;
  const faker = seeded(month, SEEDS.timeOff, index);
  const from = mondayFrom(addDays(monthStart(month), 7 * faker.number.int({ min: 0, max: 2 })));
  const weeks = faker.number.int({ min: 1, max: 2 });
  return { ...person, from, to: addDays(from, 7 * weeks - 3) };
}

/** Every person's time off that starts on or before the day, by its first day. */
export function timeOffUntil(day: string): DemoAway[] {
  const people = studioFile().people;
  const all: DemoAway[] = [];
  for (let month = 0; month <= monthOf(day); month += 1) {
    people.forEach(([person, , , weekHours], index) => {
      const away = awayIn(month, index, { person, weekHours });
      if (away !== null && away.from <= day) all.push(away);
    });
  }
  return all;
}

/** The studio's team with the time off that starts on or before the day. */
export function studioTeam(day: string): TeamToml {
  const { timezone, people } = studioFile();
  const away = timeOffUntil(day);
  const person = people.map(([account, name, email, hours]) => {
    const own = away.filter((one) => one.person === account).map(({ from, to }) => `${from}..${to}`);
    return { name, account, email, ...(hours === null ? {} : { week_hours: hours }), away: own };
  });
  return { timezone, person };
}
