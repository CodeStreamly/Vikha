// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a role, in every drawn workspace: whoever makes it, it leaves nobody with what they do not have and that
 * person did not, takes nothing away that they do not have, and never moves what they themselves may do.
 *
 * @remarks
 * Compared by what the rules of rights answer before and after for every project, kind and act, never by the records.
 * Somebody away is asked about as if they were in: their rights are back with them.
 */
import assert from 'node:assert/strict';
import { test } from '@fast-check/vitest';
import {
  gives,
  MINE,
  PROJECT_TO_COME,
  ROLE_KINDS,
  type RoleSpace,
  type RoleWhose,
  type WorkspaceMember,
} from '@vikha/domain';
import { roleChanged, type RoleChanged } from '../../src/domain/changingRoles.ts';
import type { Judging } from '../../src/domain/seatChanges.ts';
import { RoleBeyondError, RoleChangedError, RoleRefusedError } from '../../src/domain/roleRefusals.ts';
import { roleChanges } from '../drawnRoleChanges.ts';
import { makeEmail } from '../factories.ts';

/** Many drawn changes are refused, so more are drawn than usual, for enough to be taken. */
const MANY = { numRuns: 1500 };

/** The longest a test asking every right of everybody may take, on a computer busy with other work too. */
const LONGEST = 60_000;

/** Reaches from the narrowest; nothing is none of them. */
const REACHES: readonly (RoleWhose | null)[] = [null, 'own', 'people', 'projects', 'all'];

/** Every act of every kind. */
const ACTS = ROLE_KINDS.flatMap(({ id, acts }) => acts.map((act) => ({ kind: id, act })));

/** The change as it is judged; null when it is refused. */
function changed(judging: Judging, by: string, asked: Parameters<typeof roleChanged>[1]['asked']): RoleChanged | null {
  try {
    return roleChanged(judging, { by: makeEmail(by), asked, fresh: () => 'R-fresh' });
  } catch (error: unknown) {
    if ([RoleBeyondError, RoleChangedError, RoleRefusedError].some((kind) => error instanceof kind)) return null;
    throw error;
  }
}

/** The name of the refusal of a change; none when it is taken. */
function refusalBy(judging: Judging, by: string, asked: Parameters<typeof changed>[2]): string | null {
  try {
    roleChanged(judging, { by: makeEmail(by), asked, fresh: () => 'R-fresh' });
    return null;
  } catch (error: unknown) {
    return error instanceof Error ? error.name : String(error);
  }
}

/** The roles as they stand after the change. */
function spaceAfter({ space }: Judging, { role, isKept }: RoleChanged): RoleSpace {
  const others = space.roles.filter(({ id }) => id !== role.id);
  return { ...space, roles: isKept ? [...others, role] : others };
}

/** How far each act on each project reaches for this member, as if they were in. */
function reachOf(space: RoleSpace, member: WorkspaceMember): Map<string, number> {
  const seat = { ...member, state: 'active' as const };
  const places = [...space.projects.map(({ id }) => id), PROJECT_TO_COME];
  return new Map(
    ACTS.flatMap((ask) =>
      places.map((project) => {
        const widest = gives(space, seat, { ...ask, project })[0]?.whose ?? null;
        return [`${ask.kind} ${ask.act} ${project}`, REACHES.indexOf(widest)] as const;
      }),
    ),
  );
}

/** What of one's own the maker may give and take: what everybody does with theirs, and what they may do anywhere. */
function ownHeld(space: RoleSpace, maker: WorkspaceMember): Set<string> {
  const held = ACTS.filter((ask) => MINE[ask.kind]?.includes(ask.act) === true || gives(space, maker, ask).length > 0);
  return new Set(held.map(({ kind, act }) => `${kind} ${act}`));
}

/** The members before and after a change, each with what moved of their rights past what its maker has. */
function movedPast(judging: Judging, change: RoleChanged): string[] {
  const { roster, space } = judging;
  const [maker, after] = [roster.kept[0], spaceAfter(judging, change)];
  assert.ok(maker);
  const [mine, own] = [reachOf(space, maker), ownHeld(space, maker)];
  return roster.kept.flatMap((was) => {
    const now = change.moved.find(({ email }) => email === was.email) ?? was;
    const [had, has] = [reachOf(space, was), reachOf(after, now)];
    return [...had].flatMap(([right, before]) => {
      const reach = has.get(right) ?? 0;
      const widest = Math.max(before, reach);
      const isOwn = widest === 1 && own.has(right.split(' ').slice(0, 2).join(' '));
      return before === reach || isOwn || widest <= (mine.get(right) ?? 0) ? [] : [`${was.email} ${right}`];
    });
  });
}

test.prop([roleChanges], MANY)(
  'AC7: a change of a role gives nobody and takes from nobody what its maker does not have',
  ({ judging, asked }) => {
    const change = changed(judging, 'omar', asked);
    assert.deepEqual(change === null ? [] : movedPast(judging, change), []);
  },
  LONGEST,
);

test.prop([roleChanges], MANY)(
  'AC7: nobody but the owner moves by a role what they may do',
  ({ judging, asked }) => {
    const change = changed(judging, 'omar', asked);
    const maker = judging.roster.kept[0];
    assert.ok(maker);
    const spaces = change === null ? [] : [judging.space, spaceAfter(judging, change)];
    const [before, after] = spaces.map((space) => reachOf(space, maker));
    assert.deepEqual(after, before);
  },
  LONGEST,
);

test.prop([roleChanges], MANY)(
  'AC5: a removal leaves nobody with the role, and moves nobody who did not have it',
  ({ judging, asked }) => {
    const change = changed(judging, 'nadia', asked);
    const { id, to } = asked.action === 'role.remove' ? asked : { id: null, to: null };
    const had = judging.roster.kept.filter(({ role }) => role === id);
    assert.deepEqual(
      change?.moved.map(({ email, role }) => [email, role]) ?? [],
      change === null ? [] : had.map(({ email }) => [email, to]),
    );
  },
);

test.prop([roleChanges], MANY)('the owner is refused no change of a role for what they have', ({ judging, asked }) => {
  assert.notEqual(refusalBy(judging, 'nadia', asked), 'RoleBeyondError');
});
