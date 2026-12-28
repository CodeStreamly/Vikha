// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's `GanttAccess` knows a member off the team as the page relies on (`web/src/application/members.ts`):
 * by their address, apart from everyone else, and the person looking by the own row it is handed, whatever the list.
 *
 * @remarks
 * Run from the vendored bundle's own source (`test/design.ts`): a new design version that finds the person looking another
 * way fails here until the page follows it.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { rosterMembers } from '../../src/domain/members.ts';
import { designed } from '../design.ts';
import { makeEmail, makeMember } from '../factories.ts';

/** The members of a workspace owned by Dana, on the team, with Omar and Lina kept off it, as the server lists them. */
function makeMembers(): readonly WorkspaceMember[] {
  return rosterMembers({
    owner: makeEmail(),
    team: { timezone: 'Europe/Kyiv', members: [makeMember({ email: makeEmail() })] },
    kept: [
      workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance' }),
      workspaceMember({ email: makeEmail('lina'), person: null, role: 'client' }),
    ],
  });
}

test('a member off the team is known by their address, one on it by their place there', () => {
  assert.deepEqual(designed('return input.map(NS.GanttAccess.key);', makeMembers()), [
    'dev-1',
    `email:${makeEmail('omar')}`,
    `email:${makeEmail('lina')}`,
  ]);
});

test('#457: the person looking has the rights of their own row, over the list, with none, and none of an unknown', () => {
  const script = `const AX = NS.GanttAccess, own = { person: null, email: 'omar', role: 'finance', state: 'active' };
    return [AX.of(input, 'dev-1', own), AX.of(null, null, own), AX.of(input, 'dev-1', null)]
      .map((one) => NS.GanttRoles.areas({ projects: [{ id: 'harbor' }] }, one))
      .map((one) => one && [one.role, AX.level(one, 'money')]);`;
  assert.deepEqual(designed(script, makeMembers()), [['finance', 'edit'], ['finance', 'edit'], null]);
});
