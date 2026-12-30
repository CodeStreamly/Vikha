// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The bounds a change of a role is read by: every act and reach there is, the longest texts taken, what each action needs. */
import assert from 'node:assert/strict';
import { ROLE_KINDS } from '@vikha/domain';
import { test } from 'vitest';
import { roleSave } from '../../src/interface/roleBodies.ts';
import { long, wrongIn } from '../bounds.ts';
import { makeOwnRole, SEEN } from '../changingRoles.ts';

/** What the page sends when a role is made: its form, what is done, and what is said of it. */
function makeMade(role: object = {}, change: object = {}): { readonly role: object; readonly change: object } {
  const sent = { name: 'Analyst', can: { plan: SEEN }, ...role };
  return { role: sent, change: { action: 'role.add', summary: 'Made a role', comment: '', ...change } };
}

/** What the page sends of a role there is, opened over it as it is. */
const makeOpened = (action: string, role: object = {}, change: object = {}): object =>
  makeMade({ ...makeOwnRole(), ...role }, { action, seen: makeOwnRole(), ...change });

/** Whether each of these changes is one the page sends. */
const taken = (bodies: readonly object[]): boolean[] => bodies.map((body) => wrongIn(roleSave, body).length === 0);

/** The rows a role made with this row of the plan is asked for with. */
const planOf = (row: object): unknown => {
  const [asked] = roleSave(JSON.stringify(makeMade({ can: { plan: row } })));
  return 'can' in asked ? asked.can.plan : null;
};

test('every act there is, on every reach there is, is read as it was ticked', () => {
  const acts = ['see', 'create', 'change', 'delete', 'decide'];
  assert.deepEqual(
    ['all', 'projects', 'people', 'own'].map((whose) => planOf({ do: acts, whose })),
    [
      { do: acts, whose: 'all' },
      { do: acts, whose: 'projects' },
      { do: acts, whose: 'people' },
      { do: acts, whose: 'own' },
    ],
  );
});

test('every kind of data there is may be ticked in a role', () => {
  const can = Object.fromEntries(ROLE_KINDS.map(({ id }) => [id, SEEN]));
  const [asked] = roleSave(JSON.stringify(makeMade({ can })));
  assert.partialDeepStrictEqual(asked, { can });
});

test('a row ticks an act five times at most, and says its acts and its reach alone', () => {
  const row = (count: number): object => ({ do: Array.from({ length: count }, () => 'see'), whose: 'all' });
  const rows = [row(5), row(6), { do: ['see'] }, { whose: 'all' }, { ...SEEN, note: 'mine' }];
  assert.deepEqual(taken(rows.map((plan) => makeMade({ can: { plan } }))), [true, false, false, false, false]);
});

test('an id of 64 letters, a name of 400, a summary of 4000 and a reason of 2000 are taken, and none a letter longer', () => {
  const [longest, over] = [
    [{ from: long(64) }, { id: long(64) }, { name: long(400) }],
    [{ from: long(65) }, { id: long(65) }, { name: long(401) }],
  ];
  assert.deepEqual(
    [
      taken([...longest.map((role) => makeMade(role)), makeMade({}, { summary: long(4000), comment: long(2000) })]),
      taken([...over.map((role) => makeMade(role)), makeMade({}, { summary: long(4001) })]),
      taken([makeMade({}, { comment: long(2001) }), makeMade({}, { summary: '' }), makeMade({ from: '' })]),
    ],
    [
      [true, true, true, true],
      [false, false, false, false],
      [false, false, false],
    ],
  );
});

test('a role is made with no id and from none; one changed, brought back or removed says which it is', () => {
  const actions = ['role.edit', 'role.back', 'role.remove'];
  assert.deepEqual(
    [
      taken([makeMade({ id: null, from: null }), makeMade()]),
      taken(actions.map((action) => makeOpened(action, {}, { to: null }))),
      taken(actions.map((action) => makeOpened(action, { id: null }, { to: null }))),
      taken(actions.map((action) => makeOpened(action, {}, { to: null, seen: null }))),
      taken(actions.map((action) => makeOpened(action, {}, { to: null, summary: '' }))),
    ],
    [
      [true, true],
      [true, true, true],
      [false, false, false],
      [false, false, false],
      [false, false, false],
    ],
  );
});

test('a role removed says who takes its place, or that nobody does', () => {
  const removals = [{ to: 'member' }, { to: null }, {}, { to: '' }].map((to) => makeOpened('role.remove', {}, to));
  assert.deepEqual(taken(removals), [true, true, false, false]);
});

test('each action is read with what it is of: what the form was opened over, its name, its rows, the role after it', () => {
  const [said, seen] = [
    { summary: 'Made a role', comment: '' },
    { name: 'Analyst', can: { plan: SEEN } },
  ];
  const read = (body: object): unknown => roleSave(JSON.stringify(body));
  assert.deepEqual(
    [
      read(makeMade({ from: 'member' })),
      read(makeOpened('role.edit', { name: 'Planner' })),
      read(makeOpened('role.back')),
      read(makeOpened('role.remove', {}, { to: 'member' })),
    ],
    [
      [{ action: 'role.add', from: 'member', ...seen }, said],
      [{ action: 'role.edit', id: 'R-1', seen, name: 'Planner', can: seen.can }, said],
      [{ action: 'role.back', id: 'R-1', seen }, said],
      [{ action: 'role.remove', id: 'R-1', seen, to: 'member' }, said],
    ],
  );
});
