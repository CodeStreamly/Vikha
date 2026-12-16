// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A migration's file is `NNNN_snake_case.sql`, numbered one after another from 0001 with no gap or repeat.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'vitest';

/** The migrations' folder. */
const MIGRATIONS = new URL('../../migrations/', import.meta.url).pathname;

/** A migration's file name: four digits, an underscore, what it does in snake_case. */
const NAME = /^\d{4}_[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/u;

/** The SQL files of the folder, in order. */
const FILES = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort();

test.each(['1_costs.sql', '0007-costs.sql', '0007_Costs.sql', '0007_costs_.sql', '0007_.sql', '0007_costs.SQL'])(
  'the shape refuses %s',
  (name) => {
    assert.doesNotMatch(name, NAME);
  },
);

test.each(FILES)('the migration is named NNNN_snake_case.sql: %s', (name) => {
  assert.match(name, NAME);
});

test('the migrations are numbered from 0001 with no gap or repeat', () => {
  const numbers = FILES.map((name) => Number(name.slice(0, 4)));
  assert.deepEqual(
    numbers,
    numbers.map((_, index) => index + 1),
  );
});
