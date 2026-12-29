// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An invitation to an address that waits already: it stands in place of the seat that is there, so its maker holds what
 * it takes from that one, as in a save of it.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type RoleRows, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { changeMember, inviteMember } from '../../src/domain/seatChanges.ts';
import { makeJudging, makeOwnRole, makeSeat, SEEN } from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';

/** What Dana's role opens: the roles and the people, and the plan. */
const INVITING: RoleRows = {
  roles: { do: ['see', 'change'], whose: 'all' },
  people: { do: ['see', 'create'], whose: 'all' },
  plan: { do: ['see'], whose: 'all' },
};

/** Omar as he waits: invited as finance to every project. */
const WAITING = makeSeat('omar', { role: 'finance', state: 'invited' });

/** Omar as Dana sends him: the plan of the site, no more. */
const NARROW = workspaceMember({ ...WAITING, role: 'R-1', access: { projects: ['site'] } });

/** What is kept of Omar, or the refusal, once this person sends him by a save and by an invitation. */
function sentBy(name: string, was: WorkspaceMember, can: RoleRows = INVITING): string[] {
  const dana = makeSeat('dana', { role: 'R-dana' });
  const judging = makeJudging([makeOwnRole({ id: 'R-dana', name: 'Inviter', can }), makeOwnRole()], [dana, was]);
  return [changeMember, inviteMember].map((made) => {
    try {
      return made(judging, makeEmail(name), NARROW).role;
    } catch (error: unknown) {
      return String(error);
    }
  });
}

test('an invitation takes a wider access that waits away only by one who holds it, as a save does', () => {
  const refused = 'NotAllowedError: Nobody changes someone who holds more than they do: charters, see';
  assert.deepEqual(sentBy('dana', WAITING), [refused, refused]);
  assert.deepEqual(sentBy('nadia', WAITING), ['R-1', 'R-1']);
});

test('an invitation over an access its maker holds is kept', () => {
  const costs = makeSeat('omar', { role: 'R-1', state: 'invited' });
  assert.deepEqual(sentBy('dana', costs), ['R-1', 'R-1']);
  assert.deepEqual(sentBy('dana', { ...costs, role: 'R-dana' }, { plan: SEEN, ...INVITING }), ['R-1', 'R-1']);
});
