// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's shared time off calendar: its events and who each one is for.
 *
 * @remarks
 * An event counts for a person when its title holds their name or one of their aliases as a whole word, any case:
 * «Vacation — Anna». A word is letters, digits and `_` of any script, as Python's `\b` reads it.
 */
import { isDay } from './days.ts';

/** The start of the note that the calendar was not read: it goes only to one who may see time off (`seen.ts`). */
export const TIME_OFF_NOTE = 'Time off calendar not read: ';

/** An event of the calendar, first and last day inclusive. */
export interface TimeOff {
  /** The event's id in its calendar: the same at every reading, another for each repeat of a repeating one. */
  readonly id: string;
  readonly summary: string;
  readonly first: string;
  readonly last: string;
  /** Who put it in the calendar (their calendar email); empty when the source does not say. */
  readonly creator: string;
  /** For an event inside one day, how long it lasts; null for whole days. */
  readonly hours: number | null;
  /** The id of the time off Vikha wrote it for, this workspace's or another's; absent when Vikha did not write it. */
  readonly wrote?: string;
}

/** A regular expression that matches the text literally. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whether the event's title names this person (any of their names, as a whole word, any case). */
export function isFor(event: TimeOff, names: readonly string[]): boolean {
  return names.some(
    (name) =>
      name !== '' && new RegExp(`(?<![\\p{L}\\p{N}_])${literal(name)}(?![\\p{L}\\p{N}_])`, 'iu').test(event.summary),
  );
}

/**
 * A person's days off as config.toml writes them, `YYYY-MM-DD` or `YYYY-MM-DD..YYYY-MM-DD`, as first and last.
 *
 * @throws RangeError naming the person when a day is not a real one.
 */
export function dayRange(who: string, value: string): readonly [string, string] {
  const [first = '', last] = value.split('..', 2);
  const end = last ?? first;
  if (!isDay(first) || !isDay(end) || value.split('..').length > 2) {
    throw new RangeError(`person ${who}: bad away date '${value}'`);
  }
  return [first, end];
}
