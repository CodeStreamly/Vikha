// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing someone's access, for every workspace, asker and change: only one who is in and may edit the team changes
 * anybody, never themselves or the owner, never someone who holds more than they do, and never past what they hold.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { accessGiven, accessOf, workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { changeMember, memberFor, NotAllowedError, type Roster } from '../../src/domain/members.ts';
import { beyond, drawnMember } from '../drawnAccess.ts';
import { makeEmail, makeMember } from '../factories.ts';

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
    return changeMember(roster, by, member);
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

/** What the second person was given beyond what the first holds: nothing with no second, everything with no first. */
function pastOf(asker: WorkspaceMember | null, other: WorkspaceMember | null): string[] {
  if (other === null) return [];
  return asker === null ? ['everything'] : beyond(accessGiven(other), accessOf(asker));
}

test.prop([rosters, askers, asked], MANY)(
  'only one who is in and may edit the team changes anybody',
  (roster, by, member) => {
    const taken = takenOf(roster, by, member);
    const asker = taken?.asker ?? null;
    assert.deepEqual(
      taken === null ? ['active', 'edit'] : [asker?.state, asker === null ? null : accessOf(asker).areas.people],
      ['active', 'edit'],
    );
  },
);

test.prop([rosters, askers, asked], MANY)('nobody grants more than they hold themselves', (roster, by, member) => {
  const taken = takenOf(roster, by, member);
  assert.deepEqual(taken === null ? [] : pastOf(taken.asker, taken.after), []);
});

test.prop([rosters, askers, asked], MANY)(
  'nobody changes someone who holds more than they do',
  (roster, by, member) => {
    const taken = takenOf(roster, by, member);
    assert.deepEqual(taken === null ? [] : pastOf(taken.asker, taken.before), []);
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
  'the owner gives anybody else any role, rights and state, kept as given',
  (roster, member) => {
    const kept = changed(roster, makeEmail('nadia'), member);
    assert.deepEqual([kept?.role, kept?.access, kept?.state], [member.role, member.access, member.state]);
  },
);
