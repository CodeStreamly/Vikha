// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems left to act on (#444): a check switched off for a project or the workspace, a problem said not to be one
 * until its facts change, and whose word each rule takes.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PROBLEM_RULES, type Problem } from '../src/problem.ts';
import { areaOfRule, dismissalsOf, factsOfProblem, openProblems } from '../src/problemDecisions.ts';
import { makeCheck, makeDismissal, makeProblem } from './plans.ts';

test('with nothing decided every problem is left', () => {
  const problems = [makeProblem('overdue'), makeProblem('noEstimate')];
  assert.deepEqual([openProblems(problems, {}), openProblems([], { checks: [makeCheck()] })], [problems, []]);
});

test('AC5: a check switched off for a project leaves the other projects their problems, for the workspace none', () => {
  const [site, app, none] = ['site', 'app', null].map((project) => makeProblem('overdue', { project }));
  const other = makeProblem('noEstimate');
  const problems = [site, app, none, other].filter((one) => one !== undefined);
  const left = ['site', null].map((project) => openProblems(problems, { checks: [makeCheck({ project })] }));
  assert.deepEqual(left, [[app, none, other], [other]]);
});

test('AC5: the last word about a check counts, the later in the list when two are of one minute', () => {
  const problem = makeProblem('overdue');
  const [off, on] = [makeCheck(), makeCheck({ on: true })];
  const older = makeCheck({ on: true, at: '2026-12-01T10:00' });
  const left = [
    [off, on],
    [on, off],
    [off, older],
  ].map((checks) => openProblems([problem], { checks }).length);
  assert.deepEqual(left, [1, 0, 0]);
});

test('AC5: a check on in a project stays off there while the workspace has it off', () => {
  const checks = [makeCheck({ project: null }), makeCheck({ on: true })];
  assert.deepEqual(openProblems([makeProblem('overdue')], { checks }), []);
});

test('AC6: a problem said not to be one is gone until its facts change, or it is taken back', () => {
  const [problem, moved] = ['2026-12-01', '2026-12-02'].map((due) => makeProblem('overdue', { args: { due } }));
  assert.ok(problem !== undefined && moved !== undefined);
  const said = makeDismissal({ facts: factsOfProblem(problem) });
  const back = makeDismissal({ facts: said.facts, returned: true });
  assert.deepEqual(
    [[said], [said, back], [back, said]].map((dismissed) => openProblems([problem, moved], { dismissed })),
    [[moved], [problem, moved], [moved]],
  );
});

test('AC6: what was said counts for the problem, the rule and the project it names alone', () => {
  const problem = makeProblem('overdue');
  const said = makeDismissal({ facts: factsOfProblem(problem) });
  const others = [{ id: 'overdue:AC-2' }, { rule: 'noEstimate' }, { project: null }].map((over) =>
    openProblems([problem], { dismissed: [{ ...said, ...over }] }),
  );
  assert.deepEqual([openProblems([problem], { dismissed: [said] }), others], [[], [[problem], [problem], [problem]]]);
});

/** The problem of a task that starts before this one blocking it has ended. */
function makeBlocked(blocker: string): Problem {
  const args = { start: '2026-12-07', blocker, blockerDue: '2026-12-09' };
  return makeProblem('beforeBlocker', { id: `beforeBlocker:AC-1:${blocker}`, args });
}

test('AC6: of two problems about two blockers of one task, one can be said not to be one', () => {
  const [second, third] = [makeBlocked('AC-2'), makeBlocked('AC-3')];
  const said = makeDismissal({ id: second.id, rule: 'beforeBlocker', facts: factsOfProblem(second) });
  assert.deepEqual(openProblems([second, third], { dismissed: [said] }), [third]);
});

test('AC6: what was said under a task’s id alone still counts, for the blocker its facts name', () => {
  const [second, third] = [makeBlocked('AC-2'), makeBlocked('AC-3')];
  const [ofSecond, ofThird] = [second, third].map((problem) =>
    makeDismissal({ id: 'beforeBlocker:AC-1', rule: 'beforeBlocker', facts: factsOfProblem(problem) }),
  );
  assert.ok(ofSecond !== undefined && ofThird !== undefined);
  const back = { ...ofSecond, id: second.id, returned: true };
  const left = [[ofSecond], [ofSecond, ofThird], [ofSecond, back]].map((dismissed) =>
    openProblems([second, third], { dismissed }),
  );
  assert.deepEqual(left, [[third], [], [second, third]]);
});

test('AC6: what was said under a task’s id alone with no blocker in its facts is of no problem left', () => {
  const problem = makeBlocked('AC-2');
  const said = makeDismissal({ id: 'beforeBlocker:AC-1', rule: 'beforeBlocker', facts: 'start=2026-12-07' });
  assert.deepEqual(openProblems([problem], { dismissed: [said] }), [problem]);
});

test('AC6: a person’s week and a project’s charter, of no project or of one, are said not to be problems too', () => {
  const week = makeProblem('overNorm', { id: 'overNorm:dana:1', args: { planned: 52, norm: 40 } });
  delete week.project;
  const said = makeDismissal({ id: week.id, rule: week.rule, project: null, facts: factsOfProblem(week) });
  assert.deepEqual(openProblems([week], { dismissed: [said] }), []);
});

test('what was said of these problems is every word on the facts they have now, and of no other', () => {
  const problem = makeProblem('overdue');
  const facts = factsOfProblem(problem);
  const [first, back] = [makeDismissal({ facts }), makeDismissal({ facts, returned: true })];
  const others = [{ id: 'overdue:AC-2' }, { rule: 'noEstimate' }, { project: null }, { facts: 'due=2026-11-01' }];
  const told = others.map((over) => dismissalsOf([problem], [makeDismissal({ facts, ...over })]));
  const older = makeDismissal({ facts: 'due=2026-11-01', at: '2026-12-01T10:00' });
  assert.deepEqual(
    [dismissalsOf([problem], [older, first, back]), told],
    [
      [first, back],
      [[], [], [], []],
    ],
  );
});

test('with the last word on other facts nothing is told of a problem, and the others keep theirs', () => {
  const [problem, other] = [makeProblem('overdue'), makeProblem('overdue', { id: 'overdue:AC-2' })];
  const said = makeDismissal({ facts: factsOfProblem(problem) });
  const [later, ofOther] = [makeDismissal({ facts: 'due=2026-11-01', returned: true }), { ...said, id: other.id }];
  assert.deepEqual(dismissalsOf([problem, other], [said, ofOther, later]), [ofOther]);
});

test('what was said under a task’s id alone is of the blocker its facts name', () => {
  const [second, third] = [makeBlocked('AC-2'), makeBlocked('AC-3')];
  const said = makeDismissal({ id: 'beforeBlocker:AC-1', rule: 'beforeBlocker', facts: factsOfProblem(second) });
  assert.deepEqual([dismissalsOf([second, third], [said]), dismissalsOf([third], [said])], [[said], []]);
});

test('AC6: the facts are what a problem tells but names, days gone by and small moves of a daily figure', () => {
  const told = [
    makeProblem('payOverdue', { args: { n: 4, amount: 1000, currency: 'EUR', title: 'Advance', source: 'Books' } }),
    makeProblem('dayOff', { args: { n: 2, person: 'dana', date: '2026-12-09' } }),
    makeProblem('lowEvm', { args: { ms: 'Launch', spi: 0.84, cpi: null, ev: 8, pv: 16, ac: 9, basis: 'hours' } }),
    makeProblem('overNorm', { args: { planned: 52.5, week: '2026-12-07', norm: 40 } }),
    makeProblem('blockedLong', { args: { n: 5, limit: 3, since: '2026-11-26', note: 'Waiting' } }),
    makeProblem('hoursElsewhere', {
      args: { person: 'omar', who: ['kim', 'omar'], assignee: 'dana', hours: 4, total: 6 },
    }),
    makeProblem('payPartly', { args: { n: 4, amount: 600, came: 400, total: 1000, state: 'partly', upTo: null } }),
    makeProblem('noAssignee', { args: { why: 'near', n: 9, msDue: '2026-12-12' } }),
  ].map(factsOfProblem);
  assert.deepEqual(told, [
    'amount=1000;currency=EUR',
    'date=2026-12-09;n=2;person=dana',
    'basis=hours;spi=0.8',
    'norm=40;planned=50;week=2026-12-07',
    'limit=3;since=2026-11-26',
    'assignee=dana;who=kim+omar',
    'amount=600;came=400;state=partly;total=1000',
    'msDue=2026-12-12;why=near',
  ]);
});

test('AC6: the figures behind an index pass for the rule that tells the indexes, and are facts of any other', () => {
  const args = { ev: 8, pv: 16, ac: 9 };
  const told = [makeProblem('lowEvm', { args }), makeProblem('overdue', { args })].map(factsOfProblem);
  assert.deepEqual(told, ['', 'ac=9;ev=8;pv=16']);
});

test('the rules about money take the word of one who edits it, the rest of one who edits the chart', () => {
  const ofMoney = PROBLEM_RULES.filter((rule) => areaOfRule(rule) === 'money');
  assert.deepEqual(ofMoney, ['payOverdue', 'payUnconfirmed', 'payPartly', 'invoiceDate', 'noInvoiceTask', 'noRate']);
  assert.equal(areaOfRule('overdue'), 'chart');
});
