// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The bounds a member's access is read by: the longest and the shortest taken, and what there is no such thing as. */
import assert from 'node:assert/strict';
import { AREAS_BY_HAND } from '@vikha/domain';
import { test } from 'vitest';
import { memberSave } from '../../src/interface/memberBodies.ts';
import { long, wrongIn } from '../bounds.ts';
import { makeSeat, SEEN } from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';

/** What Omar's access saved so is refused for. */
const wrong = (over: object, beside: object = {}): string[] =>
  wrongIn(memberSave, { member: { ...makeSeat('omar'), ...over }, ...beside });

/** What is refused of an access given by hand. */
const wrongAccess = (access: object): string[] => wrong({ access });

/** An exception on these projects. */
const except = (projects: unknown, over: object = {}): object => ({ projects, can: { plan: SEEN }, ...over });

test('a member is read as sent, with why, and with nothing said of why as none', () => {
  const member = makeSeat('omar', { access: { areas: { money: 'none' }, projects: ['site'], except: [] } });
  assert.deepEqual(
    [memberSave(JSON.stringify({ member, note: 'For Omar' })), memberSave(JSON.stringify({ member }))],
    [
      [member, 'For Omar'],
      [member, ''],
    ],
  );
});

test('an address of 320 letters, a person of 200, a role of 64 and a reason of 2000 are taken, and none a letter longer', () => {
  const email = (letters: number): string => makeEmail().padStart(letters, 'a');
  assert.deepEqual(
    [
      wrong({ email: email(320), person: long(200), role: long(64) }, { note: long(2000) }),
      wrong({ email: email(321), person: long(201), role: long(65) }, { note: long(2001) }),
      wrong({ email: 'omar', person: '', role: '' }),
      wrong({ person: null }, { note: '' }),
    ],
    [
      [],
      ['member.email', 'member.person', 'member.role', 'note'],
      ['member.email', 'member.person', 'member.role'],
      [],
    ],
  );
});

test('a state is invited, active or left, and nothing else', () => {
  assert.deepEqual(
    ['invited', 'active', 'left', 'gone', ''].map((state) => wrong({ state })),
    [[], [], [], ['member.state'], ['member.state']],
  );
});

test('an area set by hand is closed, seen or edited, and no other area is set so', () => {
  const [first = ''] = AREAS_BY_HAND;
  assert.deepEqual(
    [
      ...['none', 'view', 'edit', 'own'].map((level) => wrongAccess({ areas: { [first]: level } })),
      wrongAccess({ areas: { wages: 'none' } }),
    ],
    [[], [], [], [`member.access.areas.${first}`], ['member.access.areas']],
  );
});

test('projects are all of them, or 500 ids of 200 letters, and no more', () => {
  const [most, over] = [Array.from({ length: 500 }, () => long(200)), Array.from({ length: 501 }, () => 'site')];
  assert.deepEqual(
    ['all', most, [], over, [long(201)], [''], 'some'].map((projects) => wrongAccess({ projects }).length),
    [0, 0, 0, 1, 1, 1, 1],
  );
});

test('an exception names its projects and its rows alone, and there are 500 at most', () => {
  const many = (count: number): object[] => Array.from({ length: count }, () => except('all'));
  assert.deepEqual(
    [
      many(500),
      many(501),
      [except(['site'], { note: 'mine' })],
      [except('some')],
      [except('all', { can: { wages: SEEN } })],
    ].map((rows) => wrongAccess({ except: rows })),
    [
      [],
      ['member.access.except'],
      ['member.access.except.0'],
      ['member.access.except.0.projects'],
      ['member.access.except.0.can'],
    ],
  );
});

test('nothing beside what the page sends is taken: in the body, of the member, or of their access', () => {
  assert.deepEqual(
    [wrong({}, { by: 'dev-1' }), wrong({ owner: true }), wrongAccess({ copy: 'all' })],
    [[''], ['member'], ['member.access']],
  );
});
