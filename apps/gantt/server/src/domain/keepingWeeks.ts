// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The working weeks set for a person, as they are kept with their card: which days they work and how many hours on
 * each, from a day on (`@vikha/domain`, `workingWeek.ts`).
 */
import type { PersonWeek } from '@vikha/domain';
import { byKeys } from './days.ts';
import { FieldRefusedError } from './recording.ts';

/** Days in a week. */
const WEEK = 7;

/** Hours in a day. */
const DAY_HOURS = 24;

/** Whether these are the hours of a week's seven days, none to a whole day on each. */
function isWeek({ hours }: PersonWeek): boolean {
  return hours.length === WEEK && hours.every((of) => of >= 0 && of <= DAY_HOURS);
}

/** Whether a week has the hours of the one before it. */
function isRepeated({ hours }: PersonWeek, before: PersonWeek | undefined): boolean {
  return before !== undefined && hours.every((of, day) => of === before.hours[day]);
}

/**
 * The weeks as they are kept: the earliest first, one with the hours of the week before it left out.
 *
 * @throws FieldRefusedError when a week is not the hours of seven days, or two count from one day.
 */
export function weeksOf(sent: readonly PersonWeek[]): PersonWeek[] {
  if (!sent.every(isWeek)) throw new FieldRefusedError('week', 'the hours of a day are from none to 24');
  const weeks = sent.map(({ from, hours }) => ({ from, hours })).sort(byKeys(({ from }) => [from]));
  if (new Set(weeks.map(({ from }) => from)).size < weeks.length) {
    throw new FieldRefusedError('weekFrom', 'two weeks cannot count from one day');
  }
  return weeks.filter((week, place) => !isRepeated(week, weeks[place - 1]));
}
