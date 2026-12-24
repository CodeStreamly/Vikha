// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What is set for a person from a day on until the next one set (a working week, a country), as it is kept: the
 * earliest first, one that changes nothing after the one before it left out.
 */
import { byKeys } from './days.ts';
import { FieldRefusedError } from './recording.ts';

/** One of them: it counts from this day. */
interface FromDay {
  readonly from: string;
}

/** Which of them changes nothing after the one before it (undefined: it is the first), and where a refusal is shown. */
interface Keeping<Set> {
  readonly isRepeated: (set: Set, before: Set | undefined) => boolean;
  readonly field: string;
}

/**
 * What was sent, in the order it is kept.
 *
 * @throws FieldRefusedError when two count from one day.
 */
export function inTurn<Set extends FromDay>(sent: readonly Set[], { isRepeated, field }: Keeping<Set>): Set[] {
  const sets = [...sent].sort(byKeys(({ from }) => [from]));
  const days = new Set(sets.map(({ from }) => from));
  if (days.size < sets.length) throw new FieldRefusedError(field, 'two cannot count from one day');
  return sets.filter((set, place) => !isRepeated(set, sets[place - 1]));
}
