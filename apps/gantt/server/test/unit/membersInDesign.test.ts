// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's `GanttAccess` knows a member off the team as the page relies on (`web/src/application/members.ts`):
 * by their address, apart from everyone else, and the person looking by the own row it is handed, whatever the list.
 *
 * @remarks
 * Read from the vendored bundle's own source and run in an empty context, as `test/architecture/accessRoles.test.ts` does: a new design
 * version that finds the person looking another way fails here until the page follows it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { rosterMembers } from '../../src/domain/members.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { REPOSITORY } from '../support.ts';

/** The design system's bundle, as vendored. */
const BUNDLE = readFileSync(new URL('apps/gantt/design-system/bundle.js', REPOSITORY), 'utf8');

/** What this expression over the bundle's `GanttAccess` (`AX`) and these members (`members`) gives. */
function designed(expression: string, members: readonly unknown[]): unknown {
  const start = BUNDLE.indexOf('const GanttAccess = (function () {');
  const source = BUNDLE.slice(start, BUNDLE.indexOf('\n})();', start) + '\n})();'.length);
  const script = `${source} const AX = GanttAccess, members = JSON.parse(given); JSON.stringify(${expression})`;
  const answer: unknown = JSON.parse(String(runInNewContext(script, { NS: {}, given: JSON.stringify(members) })));
  return answer;
}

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
  assert.deepEqual(designed('members.map(AX.key)', makeMembers()), [
    'dev-1',
    `email:${makeEmail('omar')}`,
    `email:${makeEmail('lina')}`,
  ]);
});

test('#457: the person looking has the rights of their own row, over the list, with none, and none of an unknown', () => {
  const own = "{ person: null, email: 'omar', role: 'finance', state: 'active' }";
  const looking = `[AX.of(members, 'dev-1', ${own}), AX.of(null, null, ${own}), AX.of(members, 'dev-1', null)]`;
  assert.deepEqual(designed(`${looking}.map((m) => m && [m.role, AX.level(m, 'money')])`, makeMembers()), [
    ['finance', 'edit'],
    ['finance', 'edit'],
    null,
  ]);
});
