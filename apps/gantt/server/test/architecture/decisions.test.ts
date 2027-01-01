// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the team decided about the problems (#444) leaves the server and the page the same ones: `@vikha/domain` reads
 * the checks switched off and the problems said not to be ones as the design system's `GanttChecks` does, on problems
 * and decisions drawn at random, those on the facts two of the rules told before among them.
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

/** What hours on another's task and a long block always tell, by their rules. */
const TOLD = {
  hoursElsewhere: fc
    .record({
      assignee: fc.constantFrom('dana', 'nadia'),
      who: fc.subarray(['kim', 'lee', 'omar'], { minLength: 1 }),
      ...{ hours: tenths(80), total: tenths(80) },
    })
    .chain((args) => fc.constantFrom(...args.who).map((person) => ({ ...args, person }))),
  blockedLong: fc.record({
    ...{ n: fc.nat({ max: 40 }), limit: fc.constantFrom(3, 5) },
    since: fc.constantFrom('2026-11-30', '2026-12-01', '2026-12-02'),
  }),
};

/** A problem of any rule, or of one of those two, told as it is. */
function makeDrawnProblem() {
  const [elsewhere, long] = [fc.constant('hoursElsewhere' as const), fc.constant('blockedLong' as const)];
  const others = rule.filter((one) => one !== 'hoursElsewhere' && one !== 'blockedLong');
  return fc.oneof(
    { weight: 4, arbitrary: fc.record({ rule: others, project, args: makeDrawnArgs() }) },
    fc.record({ rule: elsewhere, project, args: TOLD.hoursElsewhere }),
    fc.record({ rule: long, project, args: TOLD.blockedLong }),
  );
}

/** Problems drawn at random, each with an id of its own. */
function makeDrawnProblems() {
  return fc
    .array(makeDrawnProblem(), { minLength: 1, maxLength: 8 })
    .map((drawn) => drawn.map((one, at): Problem => ({ ...one, id: `${one.rule}:${String(at)}`, msg: one.rule })));
}

/** The facts a problem rests on, or those its rule told before, where it told others. */
function factsAsOf({ rule: of, args }: Problem, isBefore: boolean): string {
  const before = { hoursElsewhere: ['assignee', 'hours', 'person', 'total'], blockedLong: ['limit'] };
  const names = isBefore && (of === 'hoursElsewhere' || of === 'blockedLong') ? before[of] : null;
  const told = names?.map((name) => `${name}=${String(args[name])}`).join(';');
  return told ?? factsOfProblem({ id: '', rule: of, msg: of, args });
}

/** Problems with checks of their rules decided about, and some said not to be ones, by their own facts or another's. */
function makeDrawnDecisions() {
  return makeDrawnProblems().chain((problems) => {
    const one = fc.constantFrom(...problems);
    const check = fc.record({ of: one, project, on: fc.boolean(), ...decided });
    const said = fc.record({ of: one, as: one, returned: fc.boolean(), isBefore: fc.boolean(), ...decided });
    return fc.record({
      problems: fc.constant(problems),
      checks: fc.array(
        check.map(({ of, ...rest }): CheckDecision => ({ ...rest, rule: of.rule })),
        { maxLength: 4 },
      ),
      dismissed: fc.array(
        said.map(({ of, as, isBefore, ...rest }): Dismissal => {
          const { id, project: where = null } = of;
          return { ...rest, id, rule: as.rule, project: where, facts: factsAsOf(of, isBefore) };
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

/** Problems of one task before each of its blockers, and what was said of them under its own id and the former one. */
function makeDrawnBlockers() {
  const blocker = fc.constantFrom('K-1', 'K-2', 'K-3');
  const problems = fc.uniqueArray(blocker, { minLength: 1 }).map((keys) =>
    keys.map((one): Problem => {
      const told = { project: 'site', args: { start: '2026-12-01', blocker: one, blockerDue: '2026-12-03' } };
      return { ...told, id: `beforeBlocker:K-0:${one}`, rule: 'beforeBlocker', msg: 'beforeBlocker' };
    }),
  );
  const said = fc
    .record({ blocker, isFormer: fc.boolean(), returned: fc.boolean(), ...decided })
    .map(({ blocker: one, isFormer, ...rest }): Dismissal => {
      const facts = `blocker=${one};blockerDue=2026-12-03;start=2026-12-01`;
      const id = isFormer ? 'beforeBlocker:K-0' : `beforeBlocker:K-0:${one}`;
      return { ...rest, id, rule: 'beforeBlocker', project: 'site', facts };
    });
  return fc.record({ problems, dismissed: fc.array(said, { maxLength: 6 }) });
}

test.prop([makeDrawnBlockers()], { numRuns: 500 })(
  '#748: what was said of a task’s blockers, under the task’s id alone too, leaves the server the problems the page lists',
  ({ problems, dismissed }) => {
    const left = designed('return NS.GanttChecks.open(input, input.problems);', { problems, dismissed });
    assert.deepEqual(listedProblems(crossed(openProblems(problems, { dismissed }))), listedProblems(left));
  },
);

test('AC6: each problem of the demo’s plan rests on the facts the page reads, and each rule is of the area it takes', () => {
  const problems = problemsOf(buildStudioPlan(), problemSettingsOf({}));
  const read = designed('return input.problems.map(NS.GanttChecks.facts);', { problems });
  const areas = designed('return input.map(NS.GanttChecks.areaOf);', PROBLEM_RULES);
  assert.deepEqual([problems.map(factsOfProblem), PROBLEM_RULES.map(areaOfRule)], [read, areas]);
});
