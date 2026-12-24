// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * People drawn at random, for the tests that hold the shared domain to the design system's rules (`test/design.ts`):
 * the weeks they work, the countries whose public holidays are theirs, and what a workspace says of those holidays.
 */
import { fc } from '@fast-check/vitest';
import { day } from './design.ts';

/** The hours of a week's seven days: some not worked, some a part of a day. */
const weekHours = fc.array(fc.constantFrom(0, 0, 4, 7.5, 8, 8, 24), { minLength: 7, maxLength: 7 });

/** The weeks set for a person, each from a day of its own. */
const weeks = fc.uniqueArray(fc.record({ from: day, hours: weekHours }), {
  maxLength: 3,
  selector: ({ from }) => from,
});

/** A country's code, or `none`: no public holidays. */
const code = fc.constantFrom('UA', 'PL', 'none');

/** Whose public holidays are a person's, each from a day of its own; null: the workspace's. */
const countries = fc.uniqueArray(fc.record({ from: day, country: fc.option(code, { nil: null }) }), {
  maxLength: 3,
  selector: ({ from }) => from,
});

/** Days with a name. */
const named = fc.array(
  day.map((date) => ({ date, name: 'A day' })),
  { maxLength: 6 },
);

/** The public holidays of two countries, the workspace's own, and what it changed. */
export const holidays = fc.record({
  country: code,
  lists: fc.record({ UA: named, PL: named }),
  off: fc.array(day, { maxLength: 3 }),
  own: named,
});

/** A person: a weekly norm, hours a month when Settings sets them, the weeks set for them and their countries. */
export const person = fc.record({
  known: fc.record({ norm: fc.constantFrom(0, 32, 36.6, 40), weeks, countries }, { requiredKeys: ['norm'] }),
  hoursMonth: fc.option(fc.integer({ min: 0, max: 300 }), { nil: undefined }),
});
