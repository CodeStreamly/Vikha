// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the demo decided about its problems when it was made: a check switched off, a problem that is not one and its
 * task marked, by the PM's seat; a rule that found nothing is passed over; all of it goes with the example.
 *
 * @remarks
 * The copy runs over memory, its demo made on 2026-12-03 in Pat's seat; the small studio of `test/copying.ts` decides
 * about its blocked task and its site's late money figures.
 */
import assert from 'node:assert/strict';
import { openProblems, problemSettingsOf, problemsOf, type ProblemRule } from '@vikha/domain';
import { test } from 'vitest';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { makeNewcomer, openCopy, type MemoryCopy } from '../copying.ts';
import { makeDecisionChange, makeDismissed } from '../decisions.ts';
import { buildStudioPlan } from '../design.ts';
import { makeEmail } from '../factories.ts';
import { makePicture } from '../profiles.ts';

/** The copy whose first workspace is the example, which decided about the problems of these rules. */
async function withExample(decided?: {
  readonly off: ProblemRule;
  readonly dismissed: ProblemRule;
}): Promise<MemoryCopy> {
  const memory = await openCopy();
  if (decided !== undefined) Object.assign(memory.studio, { decided });
  await memory.copy.welcome(makeNewcomer());
  return memory;
}

test('the demo is made with a check switched off, a problem that is not one and its task marked, by its PM', async () => {
  const { decisions } = await withExample();
  const { checks, dismissed, marks } = await decisions.all();
  const said = { by: 'pm-1', at: 'now in Europe/Kyiv', comment: 'Set up with the demo' };
  const facts = dismissed[0]?.facts ?? '';
  const about = { id: 'blockedLong:AC-3', rule: 'blockedLong', project: 'acmewebsite', facts };
  const check = { rule: 'lowEvm', project: 'acmewebsite', on: false };
  assert.deepEqual(
    [checks, dismissed, marks],
    [[{ ...check, ...said }], [makeDismissed({ ...about, ...said })], [{ item: 'AC-3', mark: 'shared', isOn: true }]],
  );
  assert.notEqual(facts, '');
});

test('a milestone the demo decided about is not marked, and a rule that found nothing is passed over', async () => {
  const { decisions } = await withExample({ off: 'overNorm', dismissed: 'lowEvm' });
  const { checks, dismissed, marks } = await decisions.all();
  assert.deepEqual([checks, dismissed.map(({ id }) => id), marks], [[], ['lowEvm:AC-2:lowSpi'], []]);
  const quiet = await withExample({ off: 'overNorm', dismissed: 'overNorm' });
  assert.deepEqual(quiet.decisions.told, []);
});

test('#386 AC5: what the example decided goes with it, and what a person decided stays', async () => {
  const { copy, decisions } = await withExample();
  const entry = { ...makeDecisionChange('check.off' as const, { comment: 'Ours' }), at: '2026-12-04T10:00' };
  await decisions.keepCheck({ rule: 'dayOff', project: null, entry });
  await copy.clearExample(makeEmail('pat'));
  const { checks, dismissed, marks } = await decisions.all();
  assert.deepEqual([checks.map(({ rule }) => rule), dismissed, marks], [['dayOff'], [], []]);
});

test('#434: the example’s people put in their photos, all but its owner’s, and they go with it', async () => {
  const memory = await openCopy();
  const photos = ['dana', 'pat'].map((name) => ({ email: makeEmail(name), picture: makePicture() }));
  Object.assign(memory.studio, { photos });
  await memory.copy.welcome(makeNewcomer());
  const kept = [...memory.profiles.kept].map(([email, { profile }]) => [email, profile.picture]);
  await memory.copy.clearExample(makeNewcomer().email);
  assert.deepEqual([kept, memory.profiles.kept.size], [[[makeEmail(), { version: 'a' }]], 0]);
});

test('the studio decides about problems its plan has', () => {
  const plan = buildStudioPlan();
  const problems = problemsOf(plan, problemSettingsOf(null));
  const { off, dismissed } = STUDIO.decided;
  const found = [off, dismissed].map((rule) => problems.find((problem) => problem.rule === rule));
  const task = plan.items.find(({ key }) => key === found[1]?.key);
  assert.deepEqual([found.map((problem) => problem?.rule), task?.type], [['dayOff', 'duplicate'], 'task']);
  const said = { by: 'pm-1', at: '2026-12-18T10:00', comment: 'agreed' };
  const checks = [{ rule: off, project: found[0]?.project ?? null, on: false, ...said }];
  assert.ok(openProblems(problems, { checks }).length < problems.length);
});
