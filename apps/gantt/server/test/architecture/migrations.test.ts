// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A migration is the Supabase CLI's: `supabase migration new <name>` makes `<UTC YYYYMMDDHHmmss>_<name>.sql` in
 * `apps/gantt/supabase/migrations/`, each a moment after the one before it.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';

/** A migration's file name: a UTC moment to the second, an underscore, what it does in snake_case. */
const NAME = /^(?<moment>\d{14})_[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/u;

/** The SQL files of the folder, in order. */
const FILES = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort();

/** Whether fourteen digits are a real moment: a calendar day and a time of day. */
function isMoment(digits: string): boolean {
  const iso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}T${digits.slice(8, 10)}:${digits.slice(10, 12)}:${digits.slice(12, 14)}Z`;
  return !Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 19) === iso.slice(0, 19);
}

test.each([
  '0007_costs.sql',
  '2026120814353_costs.sql',
  '20261208143533-costs.sql',
  '20261208143533_Costs.sql',
  '20261208143533_costs_.sql',
  '20261208143533_.sql',
  '20261208143533_costs.SQL',
])('the shape refuses %s', (name) => {
  assert.doesNotMatch(name, NAME);
});

test.each(['20261308143533', '20261232143533', '20261208243533', '20261208146033'])(
  'the moment %s is no real one',
  (digits) => {
    assert.equal(isMoment(digits), false);
  },
);

test('the moment 20260229000000 is refused and 20280229235959 is taken: only a leap year has a 29 February', () => {
  assert.deepEqual([isMoment('20260229000000'), isMoment('20280229235959')], [false, true]);
});

test.each(FILES)('the migration is named <UTC moment>_snake_case.sql at a real moment: %s', (name) => {
  const moment = NAME.exec(name)?.groups?.['moment'] ?? '';
  assert.equal(isMoment(moment), true);
});

test('every migration comes a moment after the one before it, none at the same second', () => {
  const moments = FILES.map((name) => name.slice(0, 14));
  assert.deepEqual(moments, [...new Set(moments)]);
});
