// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A role read from its row: what it opens in the shared rules' words, its client's mark and the role it was copied from
 * only where the row has them, and everything the row says that is not known here left out and named.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { rolesRead } from '../../src/infrastructure/database/roleRows.ts';

/** A row of the workspace's own role that opens this. */
function makeRow(can: Readonly<Record<string, unknown>>, over: Readonly<Record<string, unknown>> = {}): unknown {
  return { key: 'R-1', name: 'Agency', can, is_client: false, made_from: null, ...over };
}

test('a row is read as the role it keeps, with nothing said of what it does not have', () => {
  const plan = { do: ['see', 'change'], whose: 'projects' };
  assert.deepEqual(rolesRead([makeRow({ plan })]), [
    { role: { id: 'R-1', name: 'Agency', can: { plan }, from: undefined }, unknown: [] },
  ]);
});

test('every act there is and every reach are read as they are kept', () => {
  const [scope, costs] = [
    { do: ['see', 'create', 'change', 'delete', 'decide'], whose: 'all' },
    { do: ['see'], whose: 'projects' },
  ];
  const [people, timeOff] = [
    { do: ['see'], whose: 'people' },
    { do: ['see'], whose: 'own' },
  ];
  const [one] = rolesRead([makeRow({ scope, costs, people, timeOff })]);
  assert.deepEqual([one?.role.can, one?.unknown], [{ scope, costs, people, timeOff }, []]);
});

test('the role it was copied from and the client’s mark are read, a client’s role opening only what a client’s may', () => {
  const every = { do: ['see', 'create', 'change', 'delete', 'decide'], whose: 'projects' };
  const [copied, agency] = rolesRead([
    makeRow({ plan: every }, { made_from: 'manager' }),
    makeRow({ costs: every, reports: every }, { key: 'R-2', name: null, is_client: true }),
  ]);
  assert.deepEqual(
    [
      copied?.role.from,
      copied?.role.client,
      agency?.role.client,
      agency?.role.name,
      Object.keys(agency?.role.can ?? {}),
    ],
    ['manager', undefined, true, null, ['reports']],
  );
});

test.each([
  ['a kind there is not', { wages: { do: ['see'], whose: 'all' } }, ['wages']],
  ['a reach there is not', { plan: { do: ['see'], whose: 'galaxy' } }, ['plan']],
  ['a row of another shape', { plan: 'all of it' }, ['plan']],
  ['acts there are not', { plan: { do: ['approve', 'burn'], whose: 'projects' } }, ['plan.approve', 'plan.burn']],
])('%s opens nothing and is named, and the rest of the role stands', (_what, can, unknown) => {
  const tasks = { do: ['see'], whose: 'projects' };
  const [one] = rolesRead([makeRow({ ...can, tasks })]);
  assert.deepEqual([one?.role.can.plan?.do ?? [], one?.role.can.tasks, one?.unknown], [[], tasks, unknown]);
});

test('what is known of a kind stands beside what is not', () => {
  const [one] = rolesRead([makeRow({ plan: { do: ['see', 'approve', 'change'], whose: 'projects' } })]);
  assert.deepEqual([one?.role.can.plan?.do, one?.unknown], [['see', 'change'], ['plan.approve']]);
});
