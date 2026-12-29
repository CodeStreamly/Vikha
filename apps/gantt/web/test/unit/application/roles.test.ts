// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A change of a role: what is asked of the server, what is read after it, and a refusal in the reader's words. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RoleChangedError,
  RoleRefusedError,
  RolesKeeper,
  type RoleAsked,
  type RolesStore,
} from '../../../src/application/roles.ts';
import { fakeNamedCall } from '../../calls.ts';
import { reporter } from '../../fixtures.ts';
import { makeRole } from '../../teamRoles.ts';

/** What GanttApp says of a role's edit. */
const EDIT = { action: 'role.edit', comment: 'they lead', summary: 'Site lead: tasks' } as const;

/** A keeper over a store that answers so, its words for a name taken alone, the members read again in `read`. */
function makeKeeper(answer: Error | null = null, unread: Error | null = null) {
  const asked: RoleAsked[] = [];
  const heard = reporter();
  const read = fakeNamedCall(unread);
  const store: RolesStore = {
    change: (change) => {
      asked.push(change);
      return answer === null ? Promise.resolve(change.role) : Promise.reject(answer);
    },
  };
  const said = ({ kind }: { kind: string }): string | null => (kind === 'name-taken' ? 'Take another name' : null);
  const keeper = new RolesKeeper({ store, again: () => read.call('again'), said, reporter: heard });
  return { keeper, asked, read: read.names, reports: heard.reports };
}

/** Why the edit was refused. */
function refusalOf(answer: Error): Promise<unknown> {
  const { keeper } = makeKeeper(answer);
  return keeper.save(makeRole(), { ...EDIT, seen: makeRole() }).catch((error: unknown) => error);
}

void test('AC3: the role goes as its form has it with what it was opened on, and the members are read again', async () => {
  const { keeper, asked, read, reports } = makeKeeper();
  const seen = makeRole({ name: 'Lead' });
  const drawn = { ...makeRole(), ready: false, changed: true };
  assert.deepEqual(await keeper.save(drawn, { ...EDIT, seen: { ...seen, changed: true }, by: 'pm-1' }), makeRole());
  assert.deepEqual(asked, [{ role: makeRole(), change: { ...EDIT, seen, to: null } }]);
  assert.deepEqual([read, reports], [['again'], []]);
});

void test('AC5: a removal says who its people get, and is of the role as the page has it, which GanttApp says no other of', async () => {
  const { keeper, asked } = makeKeeper();
  const removal = { ...EDIT, action: 'role.remove', to: 'member' } as const;
  await keeper.save(makeRole(), removal);
  assert.deepEqual(asked, [{ role: makeRole(), change: { ...removal, seen: makeRole() } }]);
});

void test('AC3: a role made was opened on none', async () => {
  const { keeper, asked } = makeKeeper();
  const making = { ...EDIT, action: 'role.add' } as const;
  await keeper.save(makeRole(), { ...making, seen: null });
  assert.deepEqual(asked, [{ role: makeRole(), change: { ...making, seen: null, to: null } }]);
});

void test('AC4: a ready role is sent with no name', async () => {
  const { keeper, asked } = makeKeeper();
  const ready = { id: 'finance', can: {} };
  await keeper.save(ready, { ...EDIT, action: 'role.back', seen: ready });
  assert.deepEqual(asked, [{ role: ready, change: { ...EDIT, action: 'role.back', seen: ready, to: null } }]);
});

void test('a refusal there are words for is said in them as they are, and carries no kind a form reads its own way', async () => {
  const why = await refusalOf(new RoleRefusedError('There is one', { kind: 'name-taken', field: 'name' }));
  assert.ok(why instanceof Error && 'final' in why);
  assert.deepEqual([why.message, why.final, 'kind' in why], ['Take another name', true, false]);
});

void test('one there are no words for, a conflict and any other failure come back as they are', async () => {
  const errors = [
    new RoleRefusedError('Too long', { kind: 'long', field: 'name' }),
    new RoleChangedError('It changed', makeRole()),
    new Error('offline'),
  ];
  const back = await Promise.all(errors.map(refusalOf));
  assert.deepEqual(
    back.map((error, at) => error === errors[at]),
    [true, true, true],
  );
  assert.equal(String(back[0]), 'RoleRefusedError: Too long');
});

void test('a change refused reads nothing again; one kept stands when the members cannot be read', async () => {
  const refused = makeKeeper(new Error('offline'));
  await assert.rejects(refused.keeper.save(makeRole(), EDIT), { message: 'offline' });
  const unread = makeKeeper(null, new Error('gone away'));
  assert.deepEqual(await unread.keeper.save(makeRole(), EDIT), makeRole());
  assert.deepEqual(
    [refused.read, unread.reports.map(([, { action }]) => action)],
    [[], ['read the workspace’s roles again']],
  );
});
