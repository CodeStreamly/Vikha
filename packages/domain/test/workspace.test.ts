// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The parts the copy's environment may set, in the window's order, the value a save asks for each, and what stands for
 * a choice never made.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { askedOf, FIXED_PARTS, USUAL_AI, USUAL_PROBLEMS, type WorkspaceChange } from '../src/workspace.ts';

/** A save of Lumen Works's settings, its token typed or left as set. */
function makeChange(token: string | null): WorkspaceChange {
  const tracker = {
    site: 'https://lumen.example',
    email: 'pm@lumen.example',
    projects: ['LUM', 'ACME'],
    prioritiesPage: '7',
  };
  const calendars = { calendar: 'time-off@lumen.example', teamCalendar: null };
  const parts = { ...calendars, timezone: 'Europe/Warsaw', ai: null, automations: [] };
  const [problems, holidays] = [{ to: 'github' } as const, { country: 'PL', off: [], own: [] }];
  const named = { name: 'Lumen Works', logo: null, address: null };
  return { ...named, tracker: { ...tracker, fields: null, statuses: null }, token, problems, holidays, ...parts };
}

test('a save asks each part the environment may set for its own value, in the window’s order', () => {
  assert.deepEqual(
    FIXED_PARTS.map((part) => askedOf(makeChange('token-2'), part)),
    [
      'https://lumen.example',
      'ACME,LUM',
      'pm@lumen.example',
      'token-2',
      '7',
      'time-off@lumen.example',
      'Europe/Warsaw',
    ],
  );
});

test('a token left as set asks for none', () => {
  assert.equal(askedOf(makeChange(null), 'token'), null);
});

test('a workspace that never chose has its AI off and sends its problems to Vikha’s developers on GitHub', () => {
  assert.deepEqual([USUAL_AI, USUAL_PROBLEMS], [{ on: false, provider: 'anthropic' }, { to: 'github' }]);
});
