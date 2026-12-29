// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a ready role is judged on everybody who has it: an area set by hand beside the role reaches as far as
 * the role's own row, so moving the reach moves what they see.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { readyRole, type Role, type RoleRows, type WorkspaceMember } from '@vikha/domain';
import { RoleBeyondError } from '../../src/domain/roleRefusals.ts';
import type { Judging } from '../../src/domain/seatChanges.ts';
import {
  changedBy,
  makeBack,
  makeChangedReady,
  makeEdited,
  makeJudging,
  makeOwnRole,
  makeSeat,
} from '../changingRoles.ts';

/** Every act on the roles. */
const ROLES: RoleRows = { roles: { do: ['see', 'create', 'change', 'delete'], whose: 'all' } };

/** What Omar does with roles, with the payments seen on every project when they are his too. */
const MAKER = makeOwnRole({ id: 'R-2', name: 'Lead', can: { ...readyRole('member').can, ...ROLES } });
const PAID = { ...MAKER, can: { ...MAKER.can, payments: { do: ['see'], whose: 'all' } } } as const satisfies Role;

/** Dana, on the site alone, who sees the money by hand. */
function makeByHand(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return makeSeat('dana', { access: { areas: { money: 'view' }, projects: ['site'] }, ...over });
}

/** Omar's workspace: his role, the member's as it is changed there, and Dana. */
function makeSpace(maker: Role, changed: readonly Role[], dana = makeByHand()): Judging {
  return makeJudging([maker, ...changed], [makeSeat('omar', { role: maker.id }), dana]);
}

/** The member's role with this kind of money closed in it, its reach as said. */
function makeClosed(kind: 'payments' | 'contracts', whose: 'all' | 'own'): Role {
  return makeChangedReady({ [kind]: { do: [], whose } });
}

/** What a change is refused with; null when it is taken. */
function lackedBy(name: string, judging: Judging, asked: Parameters<typeof changedBy>[2]['asked']): unknown {
  try {
    changedBy(name, judging, { asked });
    return null;
  } catch (error: unknown) {
    return error instanceof RoleBeyondError ? error.of : error;
  }
}

/** The payments, and the contracts, seen: what the maker does not have. */
const LACKS_PAY = { kind: 'payments', act: 'see' };
const LACKS_CONTRACTS = { kind: 'contracts', act: 'see' };

test('AC7: a ready role’s reach is moved, either way, only by one who has what its people see by hand', () => {
  const wider = makeEdited(readyRole('member'), { can: makeClosed('payments', 'all').can });
  const narrower = makeEdited(readyRole('member'), { can: makeClosed('contracts', 'own').can });
  const found = [
    lackedBy('omar', makeSpace(MAKER, []), wider),
    lackedBy('omar', makeSpace(MAKER, []), narrower),
    lackedBy('omar', makeSpace(MAKER, [], makeByHand({ state: 'left' })), wider),
    lackedBy('omar', makeSpace(PAID, []), wider),
    lackedBy('nadia', makeSpace(MAKER, []), wider),
    lackedBy('omar', makeSpace(MAKER, [], makeByHand({ access: {} })), wider),
  ];
  assert.deepEqual(found, [LACKS_PAY, LACKS_CONTRACTS, LACKS_PAY, null, null, null]);
});

test('AC7: a ready role is brought back only by one who has what its people see by hand', () => {
  const [wide, own] = [makeClosed('payments', 'all'), makeClosed('contracts', 'own')];
  const found = [
    lackedBy('omar', makeSpace(MAKER, [wide]), makeBack(wide)),
    lackedBy('omar', makeSpace(MAKER, [own]), makeBack(own)),
    lackedBy('omar', makeSpace(PAID, [wide]), makeBack(wide)),
    lackedBy('omar', makeSpace(MAKER, [wide], makeByHand({ access: {} })), makeBack(wide)),
  ];
  assert.deepEqual(found, [LACKS_PAY, LACKS_CONTRACTS, null, null]);
});
