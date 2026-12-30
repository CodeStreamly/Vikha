// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's roles and what everybody was given, after a change of a role, are what the design system draws after
 * the same change: the page it draws at once is the one the server sends next.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { rolesKept, rolesOf, type Role, type WorkspaceMember } from '@vikha/domain';
import { roleChanged, type RoleAsked, type RoleChanged } from '../../src/domain/changingRoles.ts';
import type { Judging } from '../../src/domain/seatChanges.ts';
import { RoleChangedError, RoleRefusedError } from '../../src/domain/roleRefusals.ts';
import { crossed, designed } from '../design.ts';
import { roleChanges } from '../drawnRoleChanges.ts';
import { makeEmail } from '../factories.ts';

/** The change by the owner; null when a field of it is refused. */
function changed(judging: Judging, asked: RoleAsked): RoleChanged | null {
  try {
    return roleChanged(judging, { by: makeEmail('nadia'), asked, fresh: () => 'R-fresh' });
  } catch (error: unknown) {
    if (error instanceof RoleChangedError || error instanceof RoleRefusedError) return null;
    throw error;
  }
}

/** The role as the form sends it. */
function draftOf(roles: readonly Role[], asked: RoleAsked): unknown {
  if (asked.action === 'role.add') return { id: 'R-fresh', from: asked.from, name: asked.name, can: asked.can };
  const held = roles.find(({ id }) => id === asked.id);
  return asked.action === 'role.edit' ? { ...held, id: asked.id, name: asked.name, can: asked.can } : { id: asked.id };
}

/**
 * The seat as the page has it before the change.
 *
 * @remarks
 * Areas set by hand are read over the role as it is after a change of it, so such a seat goes in as it is kept; only a
 * role's removal is drawn on seats that say their roles and exceptions.
 */
function drawnSeat(roles: readonly Role[], seat: WorkspaceMember, { action }: RoleAsked): unknown {
  const isByHand = action !== 'role.remove' && seat.access.areas !== undefined;
  return isByHand ? seat : { ...seat, access: undefined, ...rolesKept(roles, seat) };
}

/** What the design system makes of the roles and the members, each role's name left out where it is a ready one's. */
const DRAWN = `const R = NS.GanttRoles, { space, members, action, draft, to } = input;
  const data = { roles: space.roles, people: space.people.map((id) => ({ id })), members,
    projects: space.projects.map((p) => ({ id: p.id, team: p.people })) };
  const isGone = action === 'role.back' || action === 'role.remove';
  const roles = isGone ? R.edit.drop(data.roles, draft.id) : R.edit.save(data.roles, draft);
  const moved = action === 'role.remove' ? R.edit.move(data, members, draft.id, to) : members;
  const after = { ...data, roles, members: moved };
  return { roles: R.list(after).map(({ id, from, can, client }) => ({ id, from, can, client })),
    given: moved.map((member) => { const { roles, except } = R.kept(after, member); return { roles: roles || [], except: except || [] }; }) };`;

test.prop([roleChanges])('the lists after a change are the design system’s', ({ judging, asked }) => {
  const change = changed(judging, asked);
  fc.pre(change !== null);
  const { space, roster } = judging;
  const { role, isKept, moved } = change;
  const others = space.roles.filter(({ id }) => id !== role.id);
  const roles = isKept ? space.roles.map((one) => (one.id === role.id ? role : one)) : others;
  const listed = isKept && others.length === space.roles.length ? [...roles, role] : roles;
  const members = roster.kept.map((seat) => moved.find(({ email }) => email === seat.email) ?? seat);
  const before = roster.kept.map((seat) => drawnSeat(space.roles, seat, asked));
  const input = { space, members: before, action: asked.action, draft: draftOf(space.roles, asked) };
  assert.deepEqual(
    designed(DRAWN, { ...input, to: asked.action === 'role.remove' ? asked.to : null }),
    crossed({
      roles: rolesOf(listed).map(({ id, from, can, client }) => ({ id, from, can, client })),
      given: members.map((member) => rolesKept(listed, member)),
    }),
  );
});
