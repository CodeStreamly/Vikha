// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One person's rights asked again and again: each question has an answer of its own, worked out once, and one's own
 * record is told from what a role reaches.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { Rights, spaceOf } from '../../src/domain/rights.ts';
import { rightsByEach, TWO_PROJECTS } from '../rights.ts';

/** The days away of the people of its projects. */
const AWAY: RoleRows = { timeOff: { do: ['see'], whose: 'projects' } };

test('one’s own days are seen by a role that reaches everybody or their project, and by no other', () => {
  const ofAll: RoleRows = { timeOff: { do: ['see'], whose: 'all' } };
  const given = [[ofAll, 'all'] as const, [AWAY, ['site']] as const, [AWAY, ['app']] as const];
  const seen = given.map((one) => {
    const rights = rightsByEach([one], TWO_PROJECTS, 'dana');
    return ['dana', 'lee'].map((person) => rights.mayByRole('timeOff', 'see', person));
  });
  assert.deepEqual(seen, [
    [true, true],
    [true, false],
    [false, true],
  ]);
});

test('each act, each kind and each project is a question of its own, whatever was asked before it', () => {
  const plan = { do: ['see'], whose: 'projects' } as const;
  const own = { do: ['see', 'change'], whose: 'own' } as const;
  const rights = rightsByEach([[{ plan, people: own, timeOff: plan }, ['site']]], TWO_PROJECTS, 'dana');
  assert.deepEqual(
    [
      [rights.may('plan', 'see', 'site'), rights.may('plan', 'see', 'app')],
      [rights.may('plan', 'change', 'site'), rights.may('costs', 'see', 'site')],
      [rights.mayOthers('plan', 'see', 'site'), rights.mayOthers('plan', 'see', 'app')],
      [rights.mayFor('people', 'change', 'dana'), rights.mayFor('people', 'delete', 'dana')],
      [rights.mayByRole('people', 'see', 'dana'), rights.mayByRole('timeOff', 'see', 'dana')],
      [rights.mayFor('people', 'see', 'dana'), rights.mayFor('people', 'see', 'lee')],
    ],
    [
      [true, false],
      [false, false],
      [true, false],
      [true, false],
      [false, true],
      [true, false],
    ],
  );
});

test('kept to one project of the two they are on, rights reach the records of that one', () => {
  const plan = { do: ['see'], whose: 'projects' } as const;
  const rights = rightsByEach([[{ plan }, ['site', 'app']]], TWO_PROJECTS);
  assert.deepEqual(
    [rights.projects('plan', 'see'), rights.within('app').projects('plan', 'see')],
    [['site', 'app'], ['app']],
  );
});

test('an answer is worked out once however often it is asked', () => {
  let reads = 0;
  const { access, ...member } = workspaceMember({ email: '', person: 'dana', role: 'member' });
  const counted = {
    ...member,
    get access() {
      reads += 1;
      return access;
    },
  };
  const rights = new Rights(spaceOf(TWO_PROJECTS, []), counted);
  const first = [rights.may('tasks', 'see', 'site'), reads];
  assert.deepEqual([rights.may('tasks', 'see', 'site'), reads], first);
});
