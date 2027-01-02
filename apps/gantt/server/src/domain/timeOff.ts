// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The days off the team file gives a person. */
import { isDay } from './days.ts';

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
