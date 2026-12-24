// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The countries set for a person, as they are kept with their card: whose public holidays are their days off, from a
 * day on (`@vikha/domain`, `holidays.ts`).
 */
import type { PersonCountry } from '@vikha/domain';
import { inTurn } from './setInTurn.ts';

/** Whether a country is the one that counted before it; before the first the workspace's counts, as null does. */
function isRepeated({ country }: PersonCountry, before: PersonCountry | undefined): boolean {
  return country === (before?.country ?? null);
}

/**
 * The countries as they are kept: the earliest first, one that counted already left out.
 *
 * @throws FieldRefusedError when two count from one day.
 */
export function countriesOf(sent: readonly PersonCountry[]): PersonCountry[] {
  return inTurn(
    sent.map(({ from, country }) => ({ from, country })),
    { isRepeated, field: 'landFrom' },
  );
}
