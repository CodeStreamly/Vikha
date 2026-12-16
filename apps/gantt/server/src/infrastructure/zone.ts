// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Moments read in the team's time zone: the day and the minute a moment is there, and a wall time there as a moment.
 */

/** The parts of a moment in a zone, as numbers. */
interface Parts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

/** Two digits, as days and times are written. */
function two(value: number): string {
  return String(value).padStart(2, '0');
}

/** The calendar parts of a moment in a zone. */
function partsIn(moment: Date, zone: string): Parts {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const found = new Map(format.formatToParts(moment).map((part) => [part.type, Number(part.value)]));
  const read = (name: Intl.DateTimeFormatPartTypes): number => found.get(name) ?? 0;
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  };
}

/** The day a moment is in a zone, `2026-12-03`. */
export function dayIn(moment: Date, zone: string): string {
  const parts = partsIn(moment, zone);
  return `${String(parts.year)}-${two(parts.month)}-${two(parts.day)}`;
}

/** The minute a moment is in a zone, `2026-12-03T14:05`. */
export function minuteIn(moment: Date, zone: string): string {
  const parts = partsIn(moment, zone);
  return `${dayIn(moment, zone)}T${two(parts.hour)}:${two(parts.minute)}`;
}

/** The moment a wall time of a zone names (`2026-12-03T14:05:00` there). */
export function wallTime(text: string, zone: string): Date {
  const guess = new Date(`${text}Z`);
  const shown = partsIn(guess, zone);
  const asUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second);
  return new Date(guess.getTime() - (asUtc - guess.getTime()));
}
