// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A member read from their row: every word kept is read as it is, and what an exception says and is not known here. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { WorkspaceMember } from '@vikha/domain';
import { rowsOf } from '../../src/infrastructure/database/memberRows.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** Omar's row, finance on every project, with this exception. */
function makeRow(can: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const access = { except: [{ projects: 'all', can }] };
  return { email: makeEmail('omar'), person: null, role: 'finance', access, state: 'active', came: true };
}

/** Omar as read from this row. */
async function memberRead(row: Record<string, unknown>): Promise<WorkspaceMember | undefined> {
  const [read] = await rowsOf(scriptedDatabase(() => [row]).db, 'acme');
  return read?.[0];
}

/** The exceptions read of Omar, kept with this one. */
async function exceptRead(can: Readonly<Record<string, unknown>>): Promise<unknown> {
  return (await memberRead(makeRow(can)))?.access.except;
}

test.each(['invited', 'active', 'left'] as const)('one kept as %s is read as that', async (state) => {
  assert.equal((await memberRead({ ...makeRow({}), state }))?.state, state);
});

test('a state there is not is refused, and is nobody’s place', async () => {
  await assert.rejects(memberRead({ ...makeRow({}), state: '' }), { name: 'ZodError' });
});

test('each level set by hand is read as it is kept, and one there is not is refused', async () => {
  const areas = { chart: 'none', tasks: 'view', people: 'edit' };
  assert.deepEqual((await memberRead({ ...makeRow({}), access: { areas } }))?.access.areas, areas);
  await assert.rejects(memberRead({ ...makeRow({}), access: { areas: { chart: '' } } }), { name: 'ZodError' });
});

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
