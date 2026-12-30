// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What is told of the workspace's roles and of what a member was given: the word they go by, and who is told of all. */
import assert from 'node:assert/strict';
import { readyRole } from '@vikha/domain';
import { test } from 'vitest';
import {
  givenTold,
  isRoleWord,
  roleInvited,
  rolesSeen,
  roleTold,
  wordOfMember,
  wordOfRole,
} from '../../src/domain/rolesTold.ts';
import { membersSeen } from '../../src/domain/seatsSeen.ts';
import { makeOwnRole, makeSeat, SEEN } from '../changingRoles.ts';
import { rightsByEach } from '../rights.ts';

/** A client's role of the workspace's own. */
const guest = makeOwnRole({ id: 'R-2', from: 'client', name: 'Guest', client: true, can: {} });

/** Nobody on the plan. */
const GROUND = { people: [{ id: 'kim' }], projects: [{ id: 'site', team: ['kim'] }] };

test('a role is told with its name when it is the workspace’s own, and with the mark when it is a client’s', () => {
  assert.deepEqual(
    [roleTold(makeOwnRole()), roleTold(guest), Object.keys(roleTold(readyRole('member')))],
    [
      { id: 'R-1', from: 'member', name: 'Analyst', can: { plan: SEEN } },
      { id: 'R-2', from: 'client', name: 'Guest', can: {}, client: true },
      ['id', 'can'],
    ],
  );
});

test('a place is told by the role’s own word when there is one, by the client’s for a client, else as a member', () => {
  const words = ['owner', 'manager', 'member', 'finance', 'office', 'R-1'].map((role) => wordOfRole(role, false));
  assert.deepEqual(words, ['owner', 'manager', 'member', 'finance', 'member', 'member']);
  assert.deepEqual([wordOfRole('R-2', true), wordOfRole('client', false)], ['client', 'member']);
  assert.deepEqual(
    ['R-1', 'R-2', 'client'].map((role) => wordOfMember([makeOwnRole(), guest], makeSeat('kim', { role }))),
    ['member', 'client', 'client'],
  );
});

test('there is a word for five of the ready roles and for no other', () => {
  const roles = ['owner', 'manager', 'member', 'finance', 'client', 'office', 'R-1', ''];
  assert.deepEqual(roles.filter(isRoleWord), ['owner', 'manager', 'member', 'finance', 'client']);
});

test('an invitation calls a role by a ready one’s id, else by its name, and one that is gone as a member’s', () => {
  const told = [roleInvited('observer', null), roleInvited('client', 'Guest'), roleInvited('R-1', 'Analyst')];
  assert.deepEqual([...told, roleInvited('R-9', null)], ['observer', 'client', 'Analyst', 'member']);
});

test('a member is told with their roles and what is different for them, and with none when their role is gone', () => {
  const access = { projects: ['site'], except: [{ projects: 'all', can: { costs: SEEN } }] } as const;
  const roles = [makeOwnRole(), guest];
  const told = (role: string): unknown => givenTold(roles, makeSeat('kim', { role, access }));
  assert.deepEqual(
    [told('R-1'), told('R-2'), told('R-9'), givenTold(roles, makeSeat('nadia', { role: 'owner' }))],
    [
      { word: 'member', roles: [{ role: 'R-1', projects: ['site'] }], except: access.except },
      { word: 'client', roles: [{ role: 'R-2', projects: ['site'] }], except: access.except },
      { word: 'member', roles: [], except: [], roleGone: true },
      { word: 'owner', roles: [], except: [] },
    ],
  );
});

test('all the roles are told to one who sees the roles or the settings; to anybody else those of the people they see', () => {
  const [seat, roles] = [makeSeat('kim', { role: 'R-1' }), [makeOwnRole(), guest]];
  const seen = { do: ['see'], whose: 'all' } as const;
  const told = (can: Parameters<typeof rightsByEach>[0][number][0]): string[] =>
    rolesSeen(roles, [seat], rightsByEach([[can, 'all']], GROUND)).map(({ id }) => id);
  assert.deepEqual(
    [told({ roles: seen }), told({ settings: seen }), told({ people: seen, team: seen })],
    [['R-1', 'R-2'], ['R-1', 'R-2'], ['R-1']],
  );
});

test('of another one is told nothing that is different for them', () => {
  const access = { projects: ['site'], except: [{ projects: 'all', can: { costs: SEEN } }] } as const;
  const seat = makeSeat('kim', { person: 'kim', role: 'R-1', access });
  const rights = rightsByEach([[{ people: SEEN, team: SEEN }, ['site']]], GROUND);
  const [told] = membersSeen([seat], { roles: [makeOwnRole()], rights });
  assert.deepEqual(
    [told?.access, told?.roles, told?.except],
    [{ projects: ['site'] }, [{ role: 'R-1', projects: ['site'] }], []],
  );
});
