// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Access given by an invitation and by a save: what the asker may do is asked first, so that one who may not give
 * access is refused in the same words whoever the address belongs to, and nobody changes their own.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type Role, type RoleRows, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { invitedMember, type Invitee } from '../../src/domain/invitation.ts';
import { changeMember, inviteMember, type Judging } from '../../src/domain/seatChanges.ts';
import { makeJudging, makeOwnRole, makeSeat } from '../changingRoles.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { makeInvitee } from '../inviting.ts';
import { GIVING, judged } from '../rights.ts';

/** The owner, one who is in, one invited, one who left, one nobody knows, and Dana, who asks. */
const NAMES = ['nadia', 'omar', 'lee', 'pat', 'zoe', 'dana'];

/** What one who may not give access is told. */
const MAY_NOT = 'NotAllowedError: Only someone who may edit the team changes a person’s access';

/** Nadia's workspace, where Dana's role has these rows. */
function makeAsked(can: RoleRows): Judging {
  const seats = [makeSeat('omar'), makeSeat('lee', { state: 'invited' }), makeSeat('pat', { state: 'left' })];
  const role = makeOwnRole({ id: 'R-dana', name: 'Inviter', can });
  return makeJudging([role], [makeSeat('dana', { role: 'R-dana' }), ...seats]);
}

/** What Dana is told of each address, or the state its seat gets. */
function toldOf(asked: (name: string) => WorkspaceMember): string[] {
  return NAMES.map((name) => {
    try {
      return asked(name).state;
    } catch (error: unknown) {
      return String(error);
    }
  });
}

/** The same words of every address. */
const SAME = NAMES.map(() => MAY_NOT);

/** The rows that open all people and the roles but for the one act at hand. */
const ADDING: RoleRows = {
  people: { do: ['see', 'create', 'change', 'delete'], whose: 'all' },
  roles: { do: ['see'], whose: 'all' },
};

test('AC1: one who may add people but not give access is refused an invitation in the same words at every address', () => {
  const judging = makeAsked(ADDING);
  const invited = (given: Invitee['given']): string[] =>
    toldOf((name) => invitedMember(judging, makeEmail('dana'), makeInvitee({ email: makeEmail(name), given })));
  assert.deepEqual(
    [invited({ role: 'member', access: {} }), invited({ role: 'R-9', access: {} }), invited(null)],
    [SAME, SAME, SAME],
  );
  assert.deepEqual(
    toldOf((name) => inviteMember(judging, makeEmail('dana'), makeSeat(name, { role: 'resources' }))),
    SAME,
  );
});

test('one who may give access but not add people is refused an invitation in the same words at every address', () => {
  const judging = makeAsked({
    people: { do: ['see', 'change'], whose: 'all' },
    roles: { do: ['see', 'change'], whose: 'all' },
  });
  assert.deepEqual(
    toldOf((name) => inviteMember(judging, makeEmail('dana'), makeSeat(name))),
    SAME,
  );
});

test('AC2: one who may not give access is refused a change of it in the same words at every address', () => {
  const judging = makeAsked(ADDING);
  assert.deepEqual(
    toldOf((name) => changeMember(judging, makeEmail('dana'), makeSeat(name, { role: 'finance' }))),
    SAME,
  );
});

test('AC3: one who may give access is told of the owner’s that it is not changed', () => {
  const judging = makeAsked({ ...ADDING, roles: { do: ['see', 'change'], whose: 'all' } });
  const owners = 'NotAllowedError: The owner’s access is all of it and is not changed';
  const sent = [inviteMember, changeMember].map((made) =>
    toldOf((name) => made(judging, makeEmail('dana'), makeSeat(name, { role: 'R-dana' }))),
  );
  assert.deepEqual([sent[0]?.[0], sent[1]?.[0]], [owners, owners]);
});

/** A role that gives roles and brings people in. */
const INVITING: Role = { ...GIVING, can: { ...GIVING.can, people: { do: ['see', 'create'], whose: 'all' } } };

test('one the team lists by two addresses changes their own access by neither', () => {
  const addresses = [makeEmail('dana'), makeEmail('dana.reed')];
  const members = addresses.map((email) => makeMember({ id: 'dana', email }));
  const kept = [workspaceMember({ email: makeEmail('dana'), person: 'dana', role: 'manager' })];
  const judging = judged({ owner: makeEmail('nadia'), team: { timezone: 'UTC', members }, kept }, [], [INVITING]);
  const own = 'NotAllowedError: Nobody changes their own access; the owner does';
  const answers = [changeMember, inviteMember].map((made) =>
    ['dana', 'dana.reed'].map((name) => {
      try {
        return made(judging, makeEmail('dana'), makeSeat(name)).state;
      } catch (error: unknown) {
        return String(error);
      }
    }),
  );
  assert.deepEqual(answers, [
    [own, own],
    [own, own],
  ]);
});
