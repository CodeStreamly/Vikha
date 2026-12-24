// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The parts the copy's environment may set, in the window's order, and the value a save asks for each. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { askedOf, FIXED_PARTS, type WorkspaceChange } from '../src/workspace.ts';

/** A save of Lumen Works's settings, its token typed or left as set. */
function makeChange(token: string | null): WorkspaceChange {
  const tracker = { site: 'https://lumen.example', email: 'pm@lumen.example', project: 'LUMEN', prioritiesPage: '7' };
  const calendars = { calendar: 'time-off@lumen.example', teamCalendar: null };
  const parts = { ...calendars, timezone: 'Europe/Warsaw', ai: null, automations: [] };
  const [problems, holidays] = [{ to: 'github' } as const, { country: 'PL', off: [], own: [] }];
  const named = { name: 'Lumen Works', logo: null, address: null };
  return { ...named, tracker: { ...tracker, fields: null, statuses: null }, token, problems, holidays, ...parts };
}

test('a save asks each part the environment may set for its own value, in the window’s order', () => {
  assert.deepEqual(
    FIXED_PARTS.map((part) => askedOf(makeChange('token-2'), part)),
    ['https://lumen.example', 'LUMEN', 'pm@lumen.example', 'token-2', '7', 'time-off@lumen.example', 'Europe/Warsaw'],
  );
});

test('a token left as set asks for none', () => {
  assert.equal(askedOf(makeChange(null), 'token'), null);
});
