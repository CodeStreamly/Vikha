// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a signed-in person is in the workspace: its owner by the workspace's settings, a person whose role or rights
 * were set by their kept row, anyone else of the team a member, and a stranger nobody; and the list «Team and access»
 * shows, each person once.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { memberFor, NotAllowedError, rosterMembers, type Roster } from '../../src/domain/members.ts';
import { changeMember } from '../../src/domain/seatChanges.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { judged } from '../rights.ts';

/** Nadia owns the workspace; Dana and Omar are on its team; Omar's role was set to finance; Lee left, off the team. */
function makeRoster(over: Partial<Roster> = {}): Roster {
  return {
    owner: makeEmail('nadia'),
    team: {
      timezone: 'Europe/Kyiv',
      members: [
        makeMember({ id: 'nadia', email: makeEmail('nadia') }),
        makeMember({ id: 'dana', email: makeEmail('dana') }),
        makeMember({ id: 'omar', email: makeEmail('omar') }),
        makeMember({ id: 'ivy', email: '' }),
      ],
    },
    kept: [
      workspaceMember({ email: makeEmail('omar'), person: 'omar', role: 'finance' }),
      workspaceMember({ email: makeEmail('lee'), person: null, role: 'manager', state: 'left' }),
    ],
    ...over,
  };
}

test('the owner is the owner whatever case they sign in with, and keeps their place on the team', () => {
  assert.deepEqual(memberFor(makeRoster(), makeEmail('Nadia').toUpperCase()), {
    email: makeEmail('nadia'),
    person: 'nadia',
    role: 'owner',
    access: {},
    state: 'active',
  });
});

test('a kept row wins for its person, one of the team without a row is a member, a stranger is nobody', () => {
  const roster = makeRoster();
  assert.deepEqual(
    [makeEmail('omar'), makeEmail('dana'), makeEmail('lee'), makeEmail('zoe')].map((email) => {
      const member = memberFor(roster, email);
      return member === null ? null : [member.person, member.role, member.state];
    }),
    [['omar', 'finance', 'active'], ['dana', 'member', 'active'], [null, 'manager', 'left'], null],
  );
});

test('a workspace with no owner yet has none: its first person is a member until they are made its owner', () => {
  const roster = makeRoster({ owner: null, kept: [] });
  assert.deepEqual(
    [memberFor(roster, makeEmail('nadia'))?.role, rosterMembers(roster).map((member) => member.role)],
    ['member', ['member', 'member', 'member']],
  );
});

test('«Team and access» lists the owner, then the team who can sign in, then the kept rows off the team, once each', () => {
  assert.deepEqual(
    rosterMembers(makeRoster()).map((member) => [member.email, member.role, member.state]),
    [
      [makeEmail('nadia'), 'owner', 'active'],
      [makeEmail('dana'), 'member', 'active'],
      [makeEmail('omar'), 'finance', 'active'],
      [makeEmail('lee'), 'manager', 'left'],
    ],
  );
});

test('an owner who is not on the team is listed first all the same', () => {
  const roster = makeRoster({ owner: makeEmail('zoe'), kept: [] });
  assert.deepEqual(
    rosterMembers(roster).map((member) => [member.email, member.person, member.role]),
    [
      [makeEmail('zoe'), null, 'owner'],
      [makeEmail('nadia'), 'nadia', 'member'],
      [makeEmail('dana'), 'dana', 'member'],
      [makeEmail('omar'), 'omar', 'member'],
    ],
  );
});

test('the owner and a person whose role gives roles change another person; nobody else may', () => {
  const roster = makeRoster({
    kept: [workspaceMember({ email: makeEmail('omar'), person: 'omar', role: 'manager' })],
  });
  const dana = workspaceMember({ email: makeEmail('dana'), person: 'dana', role: 'manager' });
  const refusal = (by: string): string | null => {
    try {
      changeMember(judged(roster), by, dana);
      return null;
    } catch (error: unknown) {
      return error instanceof NotAllowedError ? error.message : String(error);
    }
  };
  assert.deepEqual([makeEmail('nadia'), makeEmail('omar'), makeEmail('dana'), makeEmail('zoe')].map(refusal), [
    null,
    null,
    'Only someone who may edit the team changes a person’s access',
    'Only someone who may edit the team changes a person’s access',
  ]);
});

test('nobody makes someone the owner or changes the owner’s access', () => {
  const roster = makeRoster();
  assert.throws(
    () =>
      changeMember(
        judged(roster),
        makeEmail('nadia'),
        workspaceMember({ email: makeEmail('dana'), person: 'dana', role: 'owner' }),
      ),
    { name: 'NotAllowedError', message: 'The workspace has one owner; nobody is made the owner here' },
  );
  assert.throws(
    () =>
      changeMember(
        judged(roster),
        makeEmail('nadia'),
        workspaceMember({ email: makeEmail('Nadia'), person: 'nadia', role: 'member' }),
      ),
    { name: 'NotAllowedError', message: 'The owner’s access is all of it and is not changed' },
  );
});

test('a changed member is kept by their lower-case email', () => {
  const kept = changeMember(
    judged(makeRoster()),
    makeEmail('nadia'),
    workspaceMember({ email: makeEmail('Dana'), person: 'dana', role: 'client' }),
  );
  assert.equal(kept.email, makeEmail('dana'));
});

/** The refusal message changeMember gives this asker for this member, or null when the change is kept. */
function refusalOf(roster: Roster, by: string, member: WorkspaceMember): string | null {
  try {
    changeMember(judged(roster, ['site', 'app']), by, member);
    return null;
  } catch (error: unknown) {
    return error instanceof NotAllowedError ? error.message : String(error);
  }
}

/** Nadia's roster where Omar is a manager and Lee, off the team, a member who may edit the settings. */
function makeManagedRoster(): Roster {
  return makeRoster({
    kept: [
      workspaceMember({ email: makeEmail('omar'), person: 'omar', role: 'manager' }),
      workspaceMember({
        email: makeEmail('lee'),
        person: null,
        role: 'member',
        access: { areas: { settings: 'edit' } },
      }),
    ],
  });
}

/** Dana with this role and these areas changed by hand. */
function makeDana(role: WorkspaceMember['role'], access: WorkspaceMember['access'] = {}): WorkspaceMember {
  return workspaceMember({ email: makeEmail('dana'), person: 'dana', role, access });
}

test('one who edits the team grants up to what they hold, not past it', () => {
  const roster = makeManagedRoster();
  assert.deepEqual(
    [
      refusalOf(roster, makeEmail('omar'), makeDana('manager')),
      refusalOf(roster, makeEmail('omar'), makeDana('member', { areas: { settings: 'edit' } })),
      refusalOf(roster, makeEmail('nadia'), makeDana('manager', { areas: { settings: 'edit' } })),
    ],
    [null, 'Nobody grants more than they hold themselves: settings, see', null],
  );
});

test('one limited to a project gives nobody another one, nor changes somebody who was given another', () => {
  const omar = { email: makeEmail('omar'), person: 'omar', role: 'manager', access: { projects: ['site'] } } as const;
  const memberOf = (name: string, project: string): WorkspaceMember =>
    workspaceMember({ email: makeEmail(name), person: null, role: 'member', access: { projects: [project] } });
  const roster = makeRoster({ kept: [workspaceMember(omar), memberOf('lee', 'app')] });
  assert.deepEqual(
    [memberOf('lina', 'site'), memberOf('lina', 'app'), memberOf('lee', 'site')].map((member) =>
      refusalOf(roster, omar.email, member),
    ),
    [
      null,
      'Nobody grants more than they hold themselves: the project app',
      'Nobody changes someone who holds more than they do: charters, see',
    ],
  );
});

test('one who edits the team changes nobody who holds more than they do', () => {
  assert.equal(
    refusalOf(
      makeManagedRoster(),
      makeEmail('omar'),
      workspaceMember({ email: makeEmail('lee'), person: null, role: 'client' }),
    ),
    'Nobody changes someone who holds more than they do: settings, see',
  );
});

test('a role the workspace does not have is given by nobody, nor an exception where the member has no role', () => {
  const held = { ...makeDana('member'), except: [] };
  const [onSite, unknown] = [
    { role: 'manager', projects: ['site'] },
    { role: 'R-9', projects: ['site'] },
  ];
  const byHand = { projects: ['app'], can: { tasks: { do: ['see'], whose: 'all' } } } as const;
  const changes = [
    { ...held, roles: [unknown] },
    { ...held, roles: [onSite], except: [byHand] },
  ];
  assert.deepEqual(
    changes.map((member) => refusalOf(makeManagedRoster(), makeEmail('nadia'), member)),
    [
      'This workspace has no role to give called R-9',
      'Nobody grants more than they hold themselves: tasks, set by hand',
    ],
  );
});

test('nobody but the owner changes their own access', () => {
  const roster = makeRoster({ kept: [workspaceMember({ email: makeEmail('omar'), person: 'omar', role: 'manager' })] });
  assert.equal(
    refusalOf(roster, makeEmail('Omar'), workspaceMember({ email: makeEmail('omar'), person: 'omar', role: 'member' })),
    'Nobody changes their own access; the owner does',
  );
});
