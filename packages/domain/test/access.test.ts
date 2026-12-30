// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A member as the page reads one: in and with nothing set by hand unless told, and what was set by hand over a role. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { AREAS_BY_HAND, rolesKept, workspaceMember, type WorkspaceMember } from '../src/index.ts';

/** Dana with this role, this set by hand. */
function makeMember(role: string, access?: WorkspaceMember['access']): WorkspaceMember {
  return workspaceMember({ email: 'dana@acme.example', person: 'dana', role, ...(access && { access }) });
}

test('a member is in, with nothing changed by hand, unless told otherwise', () => {
  const kept = makeMember('finance');
  assert.deepEqual([kept.access, kept.state], [{}, 'active']);
});

test('the areas a right is set in by hand are those the kinds of data belong to, each once', () => {
  assert.deepEqual([...AREAS_BY_HAND].sort(), [
    ...['chart', 'load', 'log', 'meetings', 'money', 'people', 'settings', 'tasks', 'timeOff'],
  ]);
});

test('an exception kept with a member is told beside those their areas make', () => {
  const kept = { projects: ['site'], can: { costs: { do: ['see' as const], whose: 'all' as const } } };
  const { roles, except } = rolesKept([], makeMember('member', { areas: { log: 'view' }, except: [kept] }));
  assert.deepEqual([roles, except.length > 1, except.at(-1)], [[{ role: 'member', projects: 'all' }], true, kept]);
});
