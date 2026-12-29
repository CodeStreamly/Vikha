// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A member read from their row: what an exception says and this version does not know. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { rowsOf } from '../../src/infrastructure/database/memberRows.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** Omar's row, finance on every project, with this exception. */
function makeRow(can: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const access = { except: [{ projects: 'all', can }] };
  return { email: makeEmail('omar'), person: null, role: 'finance', access, state: 'active', came: true };
}

/** The exceptions read of Omar, kept with this one. */
async function exceptRead(can: Readonly<Record<string, unknown>>): Promise<unknown> {
  const [read] = await rowsOf(scriptedDatabase(() => [makeRow(can)]).db, 'acme');
  return read?.[0].access.except;
}

test('a kind of an exception whose row is not understood is closed, and the others stand as they are kept', async () => {
  const risks = { do: ['see'], whose: 'projects' };
  const closed = { do: [], whose: 'own' };
  assert.deepEqual(await exceptRead({ costs: { do: ['see'], whose: 'department' }, payments: 'none of it', risks }), [
    { projects: 'all', can: { payments: closed, costs: closed, risks } },
  ]);
});

test('a kind of an exception there is not is left out, and so is an act', async () => {
  const costs = { do: ['see', 'approve'], whose: 'projects' };
  assert.deepEqual(await exceptRead({ wages: { do: [], whose: 'all' }, costs }), [
    { projects: 'all', can: { costs: { do: ['see'], whose: 'projects' } } },
  ]);
});
