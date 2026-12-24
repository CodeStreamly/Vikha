// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the team decided about the problems (#444) leaves the server and the page the same ones: `@vikha/domain` reads
 * the checks switched off and the problems said not to be ones as the design system's `GanttChecks` does, on problems
 * and decisions drawn at random.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import {
  areaOfRule,
  factsOfProblem,
  openProblems,
  PROBLEM_RULES,
  problemSettingsOf,
  problemsOf,
  type CheckDecision,
  type Dismissal,
  type Problem,
} from '@vikha/domain';
import { buildStudioPlan, crossed, day, designed, listedProblems, tenths } from '../design.ts';

/** A few of the rules, so a decision often meets a problem of its own. */
const rule = fc.constantFrom(...PROBLEM_RULES);
const project = fc.constantFrom('site', 'app', null);

/** Who decided and when, in one of three minutes, so some are of one. */
const decided = {
  by: fc.constant('dana'),
  at: fc.constantFrom('2026-12-01T10:00', '2026-12-01T10:01', '2026-12-02T09:00'),
  comment: fc.constant('Not our practice'),
};

/** What a problem may tell, by the names the rules use. */
function makeDrawnArgs() {
  const [count, figure, word] = [fc.nat({ max: 40 }), tenths(80), fc.constantFrom('Launch', 'AC-2')];
  const figures = { n: count, limit: count, spi: figure, cpi: fc.constant(null), ev: figure, pv: figure, ac: figure };
  const told = { planned: figure, amount: count, currency: fc.constantFrom('EUR', 'USD'), date: day, person: word };
  const words = { ms: word, title: word, name: word, source: word, note: fc.option(word, { nil: null }) };
  return fc.record({ ...figures, ...told, ...words }, { requiredKeys: [] });
}

/** Problems drawn at random, each with an id of its own. */
function makeDrawnProblems() {
  return fc
    .array(fc.record({ rule, project, args: makeDrawnArgs() }), { minLength: 1, maxLength: 8 })
    .map((drawn) => drawn.map((one, at): Problem => ({ ...one, id: `${one.rule}:${String(at)}`, msg: one.rule })));
}

/** Problems with checks of their rules decided about, and some said not to be ones, by their own facts or another's. */
function makeDrawnDecisions() {
  return makeDrawnProblems().chain((problems) => {
    const one = fc.constantFrom(...problems);
    const check = fc.record({ of: one, project, on: fc.boolean(), ...decided });
    const said = fc.record({ of: one, as: one, returned: fc.boolean(), ...decided });
    return fc.record({
      problems: fc.constant(problems),
      checks: fc.array(
        check.map(({ of, ...rest }): CheckDecision => ({ ...rest, rule: of.rule })),
        { maxLength: 4 },
      ),
      dismissed: fc.array(
        said.map(({ of, as, ...rest }): Dismissal => {
          const { id, project: where = null } = of;
          return { ...rest, id, rule: as.rule, project: where, facts: factsOfProblem(of) };
        }),
        { maxLength: 6 },
      ),
    });
  });
}

test.prop([makeDrawnProblems()], { numRuns: 500 })(
  'AC6: the facts of a problem are the design system’s',
  (problems) => {
    assert.deepEqual(problems.map(factsOfProblem), designed('return input.map(NS.GanttChecks.facts);', problems));
  },
);

test.prop([makeDrawnDecisions()], { numRuns: 1000 })(
  'AC5, AC6: what is decided leaves the server the problems the page lists',
  ({ problems, ...decisions }) => {
    const left = designed('return NS.GanttChecks.open(input, input.problems);', { problems, ...decisions });
    assert.deepEqual(listedProblems(crossed(openProblems(problems, decisions))), listedProblems(left));
  },
);

test('AC6: each problem of the demo’s plan rests on the facts the page reads, and each rule is of the area it takes', () => {
  const problems = problemsOf(buildStudioPlan(), problemSettingsOf({}));
  const read = designed('return input.problems.map(NS.GanttChecks.facts);', { problems });
  const areas = designed('return input.map(NS.GanttChecks.areaOf);', PROBLEM_RULES);
  assert.deepEqual([problems.map(factsOfProblem), PROBLEM_RULES.map(areaOfRule)], [read, areas]);
});
