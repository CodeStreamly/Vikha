// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What was said of a problem while its rule told other facts: it stays said for as long as what it did tell is so, and a
 * problem that began since comes back.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Dismissal } from '../src/decisions.ts';
import type { Problem } from '../src/problem.ts';
import { dismissalsOf, factsOfProblem, openProblems } from '../src/problemDecisions.ts';
import { makeDismissal, makeProblem } from './plans.ts';

/** Hours on Dana's sub-task by these people, the first of whom logged the most. */
function makeElsewhere(who: readonly string[], assignee = 'dana'): Problem {
  const [person = null] = who;
  const args = { person, who: [...who].sort(), assignee, hours: 4.2, total: 7.2 };
  return makeProblem('hoursElsewhere', { args });
}

/** Work blocked since this day for longer than this many days. */
function makeLong(since: string, limit = 3): Problem {
  return makeProblem('blockedLong', { args: { n: 6, limit, since, note: null } });
}

/** The word of 2 December that a problem of these facts is not one. */
function makeWord({ id, rule }: Problem, facts: string): Dismissal {
  return makeDismissal({ id, rule, facts, at: '2026-12-02T10:00' });
}

/** Whether each of these problems is still off the list by the word, and is told with it. */
function held(problems: readonly Problem[], said: Dismissal): boolean[][] {
  return problems.map((problem) => [
    openProblems([problem], { dismissed: [said] }).length === 0,
    dismissalsOf([problem], [said]).length === 1,
  ]);
}

/** Said, and told so; and neither. */
const [STAYS, BACK] = [
  [true, true],
  [false, false],
];

test('another hour on another’s task is the same problem; another person on it, or another assignee, is a new one', () => {
  const problem = makeElsewhere(['omar', 'kim']);
  const more = { ...problem, args: { ...problem.args, hours: 5.2, total: 8.2 } };
  const overtaken = makeElsewhere(['kim', 'omar']);
  const others = [makeElsewhere(['omar', 'kim', 'lee']), makeElsewhere(['omar', 'kim'], 'nadia')];
  const said = makeWord(problem, factsOfProblem(problem));
  assert.deepEqual(held([problem, more, overtaken, ...others], said), [STAYS, STAYS, STAYS, BACK, BACK]);
});

test('hours said of before by who logged the most stay said while that person and the assignee are the same', () => {
  const problems = [makeElsewhere(['omar', 'kim']), makeElsewhere(['kim', 'omar']), makeElsewhere(['omar'], 'nadia')];
  const said = makeWord(makeElsewhere(['omar']), 'assignee=dana;hours=3;person=omar;total=5');
  assert.deepEqual(held(problems, said), [STAYS, BACK, BACK]);
});

test('a block said of is that block alone: the next one of the same task is a new problem', () => {
  const problem = makeLong('2026-11-20');
  const said = makeWord(problem, factsOfProblem(problem));
  assert.deepEqual(held([problem, makeLong('2026-11-23')], said), [STAYS, BACK]);
});

test('a block said of before with no day stays said where it had begun by then, and is a new problem where it had not', () => {
  const problems = [makeLong('2026-11-20'), makeLong('2026-12-02'), makeLong('2026-12-03'), makeLong('2026-11-20', 5)];
  const said = makeWord(makeLong('2026-11-20'), 'limit=3');
  assert.deepEqual(held(problems, said), [STAYS, BACK, BACK, BACK]);
});
