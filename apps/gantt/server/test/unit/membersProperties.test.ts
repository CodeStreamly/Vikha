// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing someone's access, for every workspace, asker and change: only one who is in and may edit the team changes
 * anybody, never themselves or the owner, and they neither give nor take away what they do not hold.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { PROJECT_TO_COME, ROLE_KINDS, workspaceMember, type RoleAct, type WorkspaceMember } from '@vikha/domain';
import { memberFor, NotAllowedError, type Roster } from '../../src/domain/members.ts';
import { changeMember } from '../../src/domain/seatChanges.ts';
import { Rights } from '../../src/domain/rights.ts';
import { drawnMember, PROJECTS } from '../drawnAccess.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { judged } from '../rights.ts';

/** Everyone of the workspace, and Zoe, who is a stranger to it. */
const NAMES = ['nadia', 'dana', 'omar', 'lee', 'zoe'];

/** Nadia's workspace: Dana and Omar on its team, each with a kept row or without one, and Lee, off the team, kept. */
const rosters: fc.Arbitrary<Roster> = fc
  .tuple(fc.option(drawnMember('dana')), fc.option(drawnMember('omar')), drawnMember('lee'))
  .map((rows) => ({
    owner: makeEmail('nadia'),
    team: {
      timezone: 'Europe/Kyiv',
      members: ['nadia', 'dana', 'omar'].map((id) => makeMember({ id, email: makeEmail(id) })),
    },
    kept: rows.filter((row) => row !== null),
  }));

/** Who asks: the owner and the kept more often than the rest, by their email in any case. */
const askers = fc.constantFrom(...NAMES, 'Nadia', 'LEE').map((name) => makeEmail(name));

/** Anyone with any role, the owner's included, rights and state. */
const asked: fc.Arbitrary<WorkspaceMember> = fc
  .constantFrom(...NAMES)
  .chain((name) =>
    fc.oneof(
      { weight: 9, arbitrary: drawnMember(name) },
      { weight: 1, arbitrary: fc.constant(workspaceMember({ email: makeEmail(name), person: name, role: 'owner' })) },
    ),
  );

/** Most drawn changes are refused, so more are drawn than usual, for enough to be taken. */
const MANY = { numRuns: 1000 };

/** The member as the change leaves them; null when it is refused. */
function changed(roster: Roster, by: string, member: WorkspaceMember): WorkspaceMember | null {
  try {
    return changeMember(judged(roster, PROJECTS), by, member);
  } catch (error: unknown) {
    if (error instanceof NotAllowedError) return null;
    throw error;
  }
}

/** Who asks and whom they changed, before and after; null when the change was refused. */
function takenOf(
  roster: Roster,
  by: string,
  member: WorkspaceMember,
): Record<'asker' | 'before' | 'after', WorkspaceMember | null> | null {
  const after = changed(roster, by, member);
  return after === null ? null : { asker: memberFor(roster, by), before: memberFor(roster, member.email), after };
}

/** What this member may do once they are in, over the drawn workspace. */
function rightsOf(member: WorkspaceMember): Rights {
  return new Rights(judged({ owner: null, team: { timezone: 'UTC', members: [] }, kept: [] }, PROJECTS).space, {
    ...member,
    state: 'active',
  });
}

/** Every act of every kind, and whom or where it may be done for. */
const ASKED = ROLE_KINDS.flatMap(({ id, of, acts }) =>
  acts.flatMap((act: RoleAct) =>
    (of === 'project' ? [...PROJECTS, PROJECT_TO_COME] : [null]).map((at) => ({ id, act, at })),
  ),
);

/** What this member holds, each act with whom or where it is held for; nothing for nobody and for one who left. */
function heldBy(member: WorkspaceMember | null): string[] {
  if (member === null || member.state === 'left') return [];
  const rights = rightsOf({ ...member, person: null });
  return ASKED.filter(({ id, act, at }) => (at === null ? rights.mayOthers(id, act) : rights.may(id, act, at))).map(
    ({ id, act, at }) => `${id} ${act} ${at ?? ''}`,
  );
}

/** What the first of these hold that none of the others do. */
function beyond(held: WorkspaceMember | null, ...others: readonly (WorkspaceMember | null)[]): string[] {
  const known = new Set(others.flatMap(heldBy));
  return heldBy(held).filter((right) => !known.has(right));
}

test.prop([rosters, askers, asked], MANY)(
  'only one who is in and may change roles changes anybody',
  (roster, by, member) => {
    const taken = takenOf(roster, by, member);
    const asker = taken?.asker ?? null;
    assert.deepEqual(
      taken === null ? ['active', true] : [asker?.state, asker !== null && rightsOf(asker).may('roles', 'change')],
      ['active', true],
    );
  },
);

test.prop([rosters, askers, asked], MANY)('nobody gives what they do not hold themselves', (roster, by, member) => {
  const { asker = null, before = null, after = null } = takenOf(roster, by, member) ?? {};
  assert.deepEqual(beyond(after, before, asker), []);
});

test.prop([rosters, askers, asked], MANY)(
  'nobody takes away what they do not hold themselves',
  (roster, by, member) => {
    const { asker = null, before = null, after = null } = takenOf(roster, by, member) ?? {};
    assert.deepEqual(beyond(before, after, asker), []);
  },
);

test.prop([rosters, askers, asked], MANY)(
  'nobody changes their own access, the owner’s, or who the owner is',
  (roster, by, member) => {
    const after = changed(roster, by, member);
    assert.ok(after?.role !== 'owner');
    assert.ok(![by.toLowerCase(), makeEmail('nadia')].includes(after?.email ?? ''));
  },
);

test.prop([rosters, fc.constantFrom('dana', 'omar', 'lee', 'zoe').chain(drawnMember)])(
  'the owner gives anybody else any role and rights, kept as given, and takes any seat away',
  (roster, member) => {
    const kept = changed(roster, makeEmail('nadia'), member);
    const isKnown = memberFor(roster, member.email) !== null;
    assert.deepEqual([kept?.role, kept?.access], [member.role, member.access]);
    assert.equal(kept?.state === 'left', isKnown && member.state === 'left');
  },
);
