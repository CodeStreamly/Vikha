// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who decides on whose time off: a project's manager on that of its people, and nobody but the owner on their own.
 *
 * @remarks
 * Dana (`dana`) and Omar (`omar`) work on the site, which Dana manages with the ready role; Lee works on the app.
 */
import assert from 'node:assert/strict';
import { readyRole, workspaceMember, type KeptTimeOff, type TimeOffAction } from '@vikha/domain';
import { test } from 'vitest';
import { movedTimeOff } from '../../src/domain/keepingTimeOff.ts';
import { Rights, spaceOf, type PlanGround } from '../../src/domain/rights.ts';
import { timeOffSeen } from '../../src/domain/seenTimeOff.ts';
import { rightsBy } from '../rights.ts';
import { makeKeptTimeOff, makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';

/** The site with Dana and Omar on it, and the app with Lee. */
const GROUND: PlanGround = {
  projects: [
    { id: 'site', team: ['dana', 'omar'] },
    { id: 'app', team: ['lee'] },
  ],
  people: [{ id: 'dana' }, { id: 'omar' }, { id: 'lee' }],
};

/** Dana, who manages the site. */
const MANAGER = rightsBy(readyRole('manager'), GROUND, { projects: ['site'], person: 'dana' });

/** Dana, who owns the workspace. */
const OWNER = new Rights(spaceOf(GROUND, []), workspaceMember({ email: '', person: 'dana', role: 'owner' }));

/** What each action by Dana makes of this person's time off that stands so: where it stands then, or why it is refused. */
function outcomes(rights: Rights, held: Partial<KeptTimeOff>, actions: readonly TimeOffAction[]): string[] {
  const people = new Set(GROUND.people.map(({ id }) => id));
  return actions.map((action) => {
    const change = makeTimeOffChange(action, { by: 'dana' });
    const sent = makeSentTimeOff({ person: held.person ?? 'dana', reason: 'We ship that week' });
    const kept = action === 'timeOff.add' ? null : makeKeptTimeOff(held);
    try {
      return movedTimeOff(kept, sent, { change, rights, people, at: '2026-12-03T14:05' }).off.state;
    } catch (error: unknown) {
      return String(error);
    }
  });
}

/** What answers a request and what enters approved days. */
const ANSWERS = ['timeOff.approve', 'timeOff.decline', 'timeOff.add'] as const;

/** Why one may not decide on their own. */
const OWN = 'DecisionRefusedError: Nobody but the owner decides on their own time off: ask one who may edit time off';

test('a manager answers a request of their project’s people, and enters, changes and cancels their days', () => {
  assert.deepEqual(outcomes(MANAGER, { person: 'omar' }, ANSWERS), ['approved', 'declined', 'approved']);
  const approved = { person: 'omar', state: 'approved' } as const;
  assert.deepEqual(outcomes(MANAGER, approved, ['timeOff.edit', 'timeOff.withdraw']), ['approved', 'withdrawn']);
});

test('a manager decides on nobody’s time off outside their projects', () => {
  const refused = 'DecisionRefusedError: Only one who may edit time off does this';
  assert.deepEqual(outcomes(MANAGER, { person: 'lee' }, ANSWERS), [refused, refused, refused]);
});

test('a manager reads the kind and the note of their people’s time off, and nothing of anybody’s elsewhere', () => {
  const [omars, lees] = ['omar', 'lee'].map((person) => makeKeptTimeOff({ person }));
  assert.ok(omars !== undefined && lees !== undefined);
  assert.deepEqual(timeOffSeen([omars, lees], MANAGER), [omars]);
});

test('a manager decides on nothing of their own: not a request, not days entered or changed', () => {
  assert.deepEqual(outcomes(MANAGER, { person: 'dana' }, ANSWERS), [OWN, OWN, OWN]);
  assert.deepEqual(outcomes(MANAGER, { person: 'dana', state: 'approved' }, ['timeOff.edit']), [OWN]);
});

test('a manager takes back their own until its last day has passed, as anybody does', () => {
  const own = { person: 'dana', state: 'approved' } as const;
  const passed = 'DecisionRefusedError: These days have passed: ask one who may edit time off to change them';
  const back = [own, { ...own, from: '2026-12-01', to: '2026-12-02' }].flatMap((held) =>
    outcomes(MANAGER, held, ['timeOff.withdraw']),
  );
  assert.deepEqual(back, ['withdrawn', passed]);
});

test('the owner decides on their own too', () => {
  assert.deepEqual(outcomes(OWNER, { person: 'dana' }, ANSWERS), ['approved', 'declined', 'approved']);
  const approved = { person: 'dana', state: 'approved' } as const;
  assert.deepEqual(outcomes(OWNER, approved, ['timeOff.edit', 'timeOff.withdraw']), ['approved', 'withdrawn']);
});
