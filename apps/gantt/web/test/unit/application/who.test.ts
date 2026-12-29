// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name: when the page asks for the name, the ways of signing in beside it,
 * whether the copy signs in at all, whose access is read, and entering (a refusal shown, not reported; a sign-in
 * the browser dropped told; any other failure reported).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  enteringBy,
  EntryRefusedError,
  mustSayWho,
  readsMembers,
  signInWays,
  signsIn,
  type WhoSource,
} from '../../../src/application/who.ts';
import type { RoleWhose, WorkspaceRole } from '../../../../design-system/index.d.ts';
import type { SessionSource } from '../../../src/application/session.ts';
import { fakeNamedCall } from '../../calls.ts';
import { reporter } from '../../fixtures.ts';
import { makeGiven, makeRole } from '../../teamRoles.ts';
import { makePress, makeRights, makeSignedInPerson, makeTakenBack } from '../../signingIn.ts';

/** A server whose entering answers this (an Error is a rejection), keeping the names it was given. */
function whoSource(entered: Error | null = null): WhoSource & { names: string[] } {
  const { names, call } = fakeNamedCall(entered);
  return { names, enter: call };
}

void test('the page asks for the name only where the copy offers it and nobody is known yet', () => {
  assert.deepEqual(
    [
      mustSayWho({ person: null, ways: ['name'], names: [] }),
      mustSayWho({ person: null, ways: ['google', 'name'], names: [] }),
      mustSayWho({ person: makeSignedInPerson(), ways: ['name'], names: [] }),
      mustSayWho({ person: null, ways: ['google'], names: [] }),
      mustSayWho({ person: null, ways: [], names: [] }),
    ],
    [true, true, false, false, false],
  );
});

void test('the ways of signing in are those offered besides the name', () => {
  assert.deepEqual([signInWays({ ways: ['google', 'name'] }), signInWays({ ways: ['name'] })], [['google'], []]);
});

void test('a copy signs in when it offers any way but the name', () => {
  assert.deepEqual(
    [
      signsIn({ person: null, ways: ['google', 'name'], names: [] }),
      signsIn({ person: null, ways: ['google'], names: [] }),
      signsIn({ person: null, ways: ['name'], names: [] }),
      signsIn({ person: null, ways: [], names: [] }),
    ],
    [true, true, false, false],
  );
});

/** The session after entering names the person, or nobody when the browser dropped its cookies; an Error is a failure. */
function sessionAfter(read: 'kept' | 'dropped' | Error): Pick<SessionSource, 'read'> {
  const person = read === 'kept' ? makeSignedInPerson() : null;
  return {
    read: () =>
      read instanceof Error ? Promise.reject(read) : Promise.resolve({ person, ways: ['name'], names: ['Ola'] }),
  };
}

/** Entering as Ola with this server, its session read this way after it: what it rejected with (null: in), what was reported. */
async function enteredOla(who: WhoSource, sessions: Pick<SessionSource, 'read'>, how = makePress()) {
  const heard = reporter();
  const thrown: unknown = await enteringBy({ who, sessions, reporter: heard })('Ola', how).then(
    () => null,
    (error: unknown) => error,
  );
  return { thrown, reports: heard.reports };
}

void test('entering hands the name on and is done once the session names the person', async () => {
  const who = whoSource();
  const { thrown, reports } = await enteredOla(who, sessionAfter('kept'));
  assert.deepEqual([thrown, reports, who.names], [null, [], ['Ola']]);
});

void test('a browser that dropped the sign-in, as over http, is told why entering cannot work there', async () => {
  const { thrown, reports } = await enteredOla(whoSource(), sessionAfter('dropped'));
  const why =
    'This browser did not keep your sign-in: it keeps one only over https://. Open this copy at its https:// ' +
    'address; on http://localhost or http://127.0.0.1 use a browser other than Safari.';
  assert.deepEqual([thrown, reports], [new EntryRefusedError(why), []]);
});

void test('#386 AC1: a name entered into no workspace is entered, not told the browser dropped it', async () => {
  const waiting = { name: 'Ola', email: null, canAdd: true };
  const sessions = { read: () => Promise.resolve({ person: null, ways: ['name'], names: ['Ola'], waiting }) };
  assert.equal((await enteredOla(whoSource(), sessions)).thrown, null);
});

void test('a refusal rejects with its reason and is not reported', async () => {
  const refusal = new EntryRefusedError('Too small: expected string to have >=1 characters');
  const { thrown, reports } = await enteredOla(whoSource(refusal), sessionAfter('dropped'));
  assert.equal(thrown, refusal);
  assert.deepEqual(reports, []);
});

void test('#645: any other failure, of entering or of reading the session after it, rejects with the very error, reported', async () => {
  const [lost, unread] = [new TypeError('Failed to fetch'), new Error('HTTP 502')];
  const entering = await enteredOla(whoSource(lost), sessionAfter('kept'));
  const reading = await enteredOla(whoSource(), sessionAfter(unread));
  assert.deepEqual([entering.thrown === lost, reading.thrown === unread], [true, true]);
  assert.deepEqual(
    [entering.reports, reading.reports],
    [[['Failed to fetch', { action: 'enter' }]], [['HTTP 502', { action: 'enter' }]]],
  );
});

void test('#645: an entry the person took back is no fault to report', async () => {
  const { thrown, reports } = await enteredOla(whoSource(new Error('aborted')), sessionAfter('kept'), makeTakenBack());
  assert.deepEqual([String(thrown), reports], ['Error: aborted', []]);
});

void test('#457: whoever may see the people is given them, on the team or off it; nobody else asks for them', () => {
  const people = [
    makeSignedInPerson({ member: null }),
    makeSignedInPerson({ role: 'member', rights: makeRights({ role: 'member' }) }),
    makeSignedInPerson({ role: 'member', rights: makeRights({ role: 'client' }) }),
    makeSignedInPerson({ rights: null }),
    null,
  ];
  assert.deepEqual(
    people.map((person) => readsMembers({ person, ways: ['google', 'name'], names: [] })),
    [true, true, false, false, false],
  );
});

void test('AC1: whoever sees the roles or the settings by a role of the workspace is given the list, and one who left is not', () => {
  const seeing = (kind: 'roles' | 'settings' | 'people' | 'tasks', whose: RoleWhose = 'all') =>
    makeRole({ can: { [kind]: { do: ['see'], whose } } });
  const access = { projects: ['site'] };
  const [lead, left] = [
    makeRights({ role: 'site-lead', access }),
    makeRights({ role: 'site-lead', access, state: 'left' }),
  ];
  const people = [
    makeSignedInPerson({ rights: lead, roles: [seeing('roles')] }),
    makeSignedInPerson({ rights: lead, roles: [seeing('settings')] }),
    makeSignedInPerson({ rights: lead, roles: [seeing('people', 'projects')] }),
    makeSignedInPerson({ rights: lead, roles: [seeing('people', 'own')] }),
    makeSignedInPerson({ rights: lead, roles: [seeing('tasks')] }),
    makeSignedInPerson({ rights: left, roles: [seeing('roles')] }),
  ];
  assert.deepEqual(
    people.map((person) => readsMembers({ person, ways: ['google'], names: [] })),
    [true, true, true, false, false, false],
  );
});

void test('AC1: a role of the workspace opens the list on every project or on those given, and with no project named on none', () => {
  const roles: WorkspaceRole[] = [{ id: 'site-lead', can: { people: { do: ['see'], whose: 'projects' } } }];
  const given = (projects: 'all' | string[]) => makeGiven({ roles: [{ role: 'site-lead', projects }] });
  const people = [
    makeRights({ role: 'site-lead', access: { projects: 'all' } }),
    { ...makeRights({ role: 'site-lead', access: { projects: 'all' } }), given: given('all') },
    { ...makeRights({ role: 'site-lead', access: { projects: ['site'] } }), given: given(['site']) },
    makeRights({ role: 'site-lead' }),
  ].map((rights) => makeSignedInPerson({ rights, roles }));
  assert.deepEqual(
    people.map((person) => readsMembers({ person, ways: ['google'], names: [] })),
    [true, true, true, false],
  );
});

void test('AC1: a client’s role opens no list, whatever it is ticked for', () => {
  const role = makeRole({ client: true, can: { people: { do: ['see'], whose: 'projects' } } });
  const rights = makeRights({ role: 'site-lead', access: { projects: ['site'] } });
  const person = makeSignedInPerson({ rights, roles: [role] });
  assert.equal(readsMembers({ person, ways: ['google'], names: [] }), false);
});

void test('a copy with no sign-in reads nobody’s access: whoever enters on its machine is its owner', () => {
  assert.equal(readsMembers({ person: makeSignedInPerson(), ways: ['name'], names: [] }), false);
});
