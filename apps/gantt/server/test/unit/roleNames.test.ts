// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a role may be called: two that look alike are one name, and one with nothing seen in it is no name. */
import assert from 'node:assert/strict';
import { readyRole } from '@vikha/domain';
import { test } from 'vitest';
import { nameKept } from '../../src/domain/roleNames.ts';
import { RoleRefusedError } from '../../src/domain/roleRefusals.ts';
import { makeOwnRole } from '../changingRoles.ts';

/** The workspace's roles: a ready one, which has no name, and two of its own. */
const ROLES = [readyRole('member'), makeOwnRole({ name: 'QA Lead' }), makeOwnRole({ id: 'R-2', name: 'C++' })];

/** The name as it is kept for the role of this id, or the kind of its refusal. */
function namedAs(name: string, id: string | null = null): string {
  try {
    return `kept as «${nameKept(ROLES, name, id)}»`;
  } catch (error: unknown) {
    return error instanceof RoleRefusedError ? error.kind : String(error);
  }
}

test.each([
  ['in another letter case', 'qa lead'],
  ['with spaces round it', ' QA Lead '],
  ['with two spaces in it', 'QA  Lead'],
  ['with a space that breaks no line', 'QA\u00a0Lead'],
  ['with a letter that is not drawn', 'QA\u200b Lead'],
  ['with one after it, and a space before that', 'QA Lead \u2060'],
  ['in wide letters', '\uff31\uff21 Lead'],
])('a name that looks like another role’s is taken: %s', (_how, name) => {
  assert.equal(namedAs(name), 'name-taken');
});

test('a name another role has but for a letter that only capitals make the same is a name of its own', () => {
  const roles = [makeOwnRole({ name: 'Stra\u00dfe' })];
  assert.equal(nameKept(roles, 'Strasse', null), 'Strasse');
});

test('a name with nothing seen in it is empty', () => {
  assert.deepEqual(
    ['', '  ', '\u200b', ' \u2060 '].map((name) => namedAs(name)),
    ['empty', 'empty', 'empty', 'empty'],
  );
});

test('a name is kept as it was typed but for the spaces round it, its signs part of it, its own free to its role', () => {
  assert.deepEqual(
    [namedAs(' C '), namedAs('QALead'), namedAs('Site  Lead'), namedAs('qa lead', 'R-1'), namedAs('x'.repeat(41))],
    ['kept as «C»', 'kept as «QALead»', 'kept as «Site  Lead»', 'kept as «qa lead»', 'long'],
  );
});
