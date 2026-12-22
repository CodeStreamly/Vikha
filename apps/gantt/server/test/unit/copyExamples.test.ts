// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The examples of a copy's own files (`deploy/examples/`): the team file and the payments file a team fills in are
 * read through the server's own adapter and validators, so the shape they show is the shape the server takes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { TomlTeamFile } from '../../src/infrastructure/files.ts';
import { parsed, PAYMENTS } from '../../src/infrastructure/parse.ts';
import { REPOSITORY } from '../support.ts';

/** The folder of the examples. */
const EXAMPLES = new URL('deploy/examples/', REPOSITORY).pathname;

test('the example team file gives its three people with their weekly hours, and its time zone', () => {
  const team = new TomlTeamFile(`${EXAMPLES}config.toml`).document();
  assert.deepEqual(
    [team.timezone, team.person?.map((person) => [person.name, person.week_hours])],
    [
      'Europe/Lisbon',
      [
        ['Nadia', 40],
        ['Omar', 30],
        ['Pat', undefined],
      ],
    ],
  );
});

test('the example payments file gives its three payments, each with its currency and invoices', () => {
  const { payments } = parsed(PAYMENTS, readFileSync(`${EXAMPLES}payments.json`, 'utf8'));
  assert.deepEqual(
    payments?.map((payment) => [payment.id, payment.currency, payment.invoices?.length]),
    [
      ['PAY-1', 'EUR', 1],
      ['PAY-2', 'EUR', 0],
      ['PAY-3', 'USD', 0],
    ],
  );
});
