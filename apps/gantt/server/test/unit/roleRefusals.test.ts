// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Each refusal of a change of a role by its own name and words, and an error of the core by the name a report shows. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { RoleAsked } from '../../src/domain/changingRoles.ts';
import { NamingRefusedError } from '../../src/domain/naming.ts';
import { PrioritiesUnreadError } from '../../src/domain/pullFailure.ts';
import { RoleRefusedError } from '../../src/domain/roleRefusals.ts';
import {
  changedBy,
  makeAdded,
  makeEdited,
  makeJudging,
  makeOwnRole,
  makeRemoved,
  makeSeat,
  SEEN,
} from '../changingRoles.ts';

/** Omar, whose role makes roles and opens nothing else. */
const MAKER = { id: 'R-9', name: 'Maker', can: { roles: { do: ['see', 'create'], whose: 'all' } } } as const;

/** What the change by this person is refused with: the error's name and its words. */
function refusal(name: string, asked: RoleAsked): unknown {
  const seats = [makeSeat('omar', { role: MAKER.id, access: { projects: 'all' } }), makeSeat('lee', { role: 'R-1' })];
  try {
    return changedBy(name, makeJudging([makeOwnRole(), MAKER], seats), { asked });
  } catch (error: unknown) {
    return String(error);
  }
}

test('a role that gives more than its maker has, one changed meanwhile, a name taken and people left each say so', () => {
  const stale = makeEdited(makeOwnRole(), { seen: { name: 'Before', can: {} } });
  assert.deepEqual(
    [
      refusal('omar', makeAdded({ name: 'Crew', can: { plan: SEEN } })),
      refusal('nadia', stale),
      refusal('nadia', makeAdded()),
      refusal('nadia', makeRemoved(makeOwnRole())),
    ],
    [
      'RoleBeyondError: Nobody gives or takes away by a role what they do not have themselves',
      'ConflictError: This role changed since you opened it. Look at it again, then make your change.',
      'RefusedError: Another role of this workspace has this name',
      'RefusedError: People have this role (1): say which they get instead',
    ],
  );
});

test('each refusal of a field of a role is told in its own words', () => {
  const kinds = ['empty', 'long', 'name-taken', 'gone', 'mark', 'ready', 'own', 'teams'] as const;
  assert.deepEqual(
    kinds.map((kind) => new RoleRefusedError('name', kind).message),
    [
      'A role needs a name',
      'The name of a role is longer than 40 letters',
      'Another role of this workspace has this name',
      'This workspace has no such role any more',
      'A client’s role gives way to a client’s, and a role of the team to one of the team',
      'A role that comes with Vikha is brought back, not removed',
      'Only a role that comes with Vikha is brought back as it came',
      'This workspace keeps no teams yet, so no role reaches the people of one',
    ],
  );
});

test('a name that may not be given and priorities that were not read are reported by names of their own', () => {
  assert.deepEqual(
    [new NamingRefusedError(), new PrioritiesUnreadError('access')].map(({ name }) => name),
    ['NamingRefusedError', 'PrioritiesUnreadError'],
  );
});
