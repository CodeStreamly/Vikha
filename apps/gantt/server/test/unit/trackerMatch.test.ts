// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a person is among the tracker's people: the match they said wins over the team's record of their email, saying
 * nobody falls back to it, and they are asked only while neither says anything.
 *
 * @remarks
 * The team is the fixtures': Dana (dev-1, `dana@acme.example`) and Pat (pm-1, with no email on the team).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isUnmatched, personOnChart, withMatch } from '../../src/domain/trackerMatch.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** Pat's email, which the team does not know. */
const OWNER = makeEmail('pat');

/** The cases: what was said for whom, the email asked, and who that person is on the chart and whether to ask. */
const CASES = [
  { matches: undefined, email: OWNER, expected: [null, true] },
  { matches: { [OWNER]: 'pm-1' }, email: OWNER, expected: ['pm-1', false] },
  { matches: { [OWNER]: 'pm-1' }, email: makeEmail('PAT'), expected: ['pm-1', false] },
  { matches: { [OWNER]: null }, email: OWNER, expected: [null, false] },
  { matches: undefined, email: makeEmail(), expected: ['dev-1', false] },
  { matches: { [makeEmail()]: 'pm-1' }, email: makeEmail(), expected: ['pm-1', false] },
  { matches: { [makeEmail()]: null }, email: makeEmail(), expected: ['dev-1', false] },
] as const;

test('a match said wins over the team, nobody said falls back to it, and only a person neither names is asked', () => {
  const team = teamFrom(makeSeedTeam());
  const seen = CASES.map(({ matches, email }) => {
    return [personOnChart({ matches }, team, email), isUnmatched({ matches }, team, email)];
  });
  assert.deepEqual(
    seen,
    CASES.map(({ expected }) => expected),
  );
});

test("a match is kept under the person's email in lower case, beside the others, and changed or undone in place", () => {
  const held = makeKeptWorkspace({ settings: makeWorkspaceSettings({ matches: { [makeEmail()]: 'dev-1' } }) });
  const matched = withMatch(held, makeEmail('Pat'), 'pm-1');
  const undone = withMatch(matched, OWNER, null);
  assert.deepEqual(
    [matched.settings.matches, undone.settings.matches, undone.name, held.settings.matches],
    [
      { 'dana@acme.example': 'dev-1', 'pat@acme.example': 'pm-1' },
      { 'dana@acme.example': 'dev-1', 'pat@acme.example': null },
      'Acme',
      { 'dana@acme.example': 'dev-1' },
    ],
  );
});
