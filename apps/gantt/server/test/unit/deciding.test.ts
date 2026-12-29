// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may decide about a problem, and what is kept of the decision: the editor of the rule's area, for a project or, with
 * the settings and the sight of every project, the whole workspace; a reason only where a problem is said not to be one.
 */
import assert from 'node:assert/strict';
import type { ProjectsSeen } from '@vikha/domain';
import { test } from 'vitest';
import {
  checkDecided,
  checkShown,
  markDecided,
  problemDecided,
  problemShown,
  type Deciding,
} from '../../src/domain/deciding.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { OutOfReachError } from '../../src/domain/seen.ts';
import { makeCheckDecision, makeDecisionChange, makeDismissed } from '../decisions.ts';
import { makeMilestone } from '../planning.ts';
import { makeRights, rightsByEach } from '../rights.ts';
import type { Rights } from '../../src/domain/rights.ts';
import type { Access } from '../setAreas.ts';

/** The site's check for a missing charter. */
const CHARTER = { rule: 'charterMissing', project: 'site' };

/** Every right on every project, with these areas changed. */
function makeAreas(areas: Partial<Access['areas']> = {}, projects: ProjectsSeen = 'all'): Rights {
  const whole = { chart: 'edit', tasks: 'edit', money: 'edit', people: 'edit', settings: 'edit' } as const;
  return makeRights({ projects, areas: { ...whole, ...areas } });
}

/** A decision by pm-1 on 3 Dec 2026, with the owner's rights unless given. */
function makeDeciding<A extends string>(action: A, over: Partial<Deciding<A>> = {}): Deciding<A> {
  const change = makeDecisionChange(action);
  return { change, rights: makeAreas(), people: new Set(['pm-1']), at: '2026-12-03T14:05', ...over };
}

/** The refusal of one who may not decide. */
function refused(message: string): object {
  return { name: 'DecisionRefusedError', message };
}

test('AC5: a check switched off is kept with who did it, when and why, and shown as off', () => {
  const decided = checkDecided(CHARTER, makeDeciding('check.off'));
  assert.deepEqual(decided.entry, { ...makeDecisionChange('check.off'), at: '2026-12-03T14:05' });
  assert.deepEqual(checkShown(decided), makeCheckDecision());
});

test('AC5: a check switched on or kept is shown as on', () => {
  const on = checkShown(checkDecided(CHARTER, makeDeciding('check.on')));
  const kept = checkShown(checkDecided(CHARTER, makeDeciding('check.keep')));
  assert.deepEqual([on, kept], [makeCheckDecision({ on: true }), makeCheckDecision({ on: true })]);
});

test('AC5: a check of the whole workspace is decided only by one who edits its settings', () => {
  const whole = { ...CHARTER, project: null };
  const viewer = makeDeciding('check.off', { rights: makeAreas({ settings: 'view' }) });
  assert.throws(
    () => checkDecided(whole, viewer),
    refused('Only one who edits the settings decides about a check of the whole workspace'),
  );
  assert.equal(checkDecided(CHARTER, viewer).project, 'site');
  assert.equal(checkDecided(whole, makeDeciding('check.off')).project, null);
});

test('a check of the whole workspace is decided only by one who sees every project; of one project, by one who sees it', () => {
  const limited = makeDeciding('check.off', { rights: makeAreas({}, ['site', 'app']) });
  const refusal = new OutOfReachError('decides about a check of the whole workspace');
  assert.throws(() => checkDecided({ ...CHARTER, project: null }, limited), refusal);
  assert.equal(checkDecided(CHARTER, limited).project, 'site');
});

test('a problem of no project is decided, and taken back, only by one who sees every project', () => {
  const rights = makeAreas({}, ['site', 'app']);
  const week = makeDismissed({ id: 'overNorm:dev-1:20794', rule: 'overNorm', project: null });
  const refusal = new OutOfReachError('decides about a problem of no single project');
  assert.throws(() => problemDecided(week, makeDeciding('problem.dismiss', { rights })), refusal);
  assert.throws(() => problemDecided(week, makeDeciding('problem.return', { rights })), refusal);
  assert.equal(problemDecided(week, makeDeciding('problem.dismiss')).project, null);
  assert.equal(problemDecided(makeDismissed(), makeDeciding('problem.dismiss', { rights })).project, 'site');
});

test('a problem of the chart is decided by an editor of the chart, one of money by an editor of money', () => {
  const [ofChart, ofMoney] = [makeDismissed(), makeDismissed({ rule: 'payOverdue' })];
  const deciding = (areas: Partial<Access['areas']>): Deciding<'problem.dismiss'> =>
    makeDeciding('problem.dismiss', { rights: makeAreas(areas) });
  const [noChart, noMoney] = [deciding({ chart: 'view' }), deciding({ money: 'view' })];
  assert.throws(
    () => problemDecided(ofChart, noChart),
    refused('You may not edit the chart, so not decide about this'),
  );
  assert.throws(
    () => problemDecided(ofMoney, noMoney),
    refused('You may not edit the money, so not decide about this'),
  );
  assert.deepEqual(
    [problemDecided(ofMoney, noChart).id, problemDecided(ofChart, noMoney).id],
    ['overdue:AC-1', 'overdue:AC-1'],
  );
});

test('AC6: a problem said not to be one is shown so with its facts, and as returned once taken back', () => {
  const { id, rule, project, facts } = makeDismissed();
  const about = { id, rule, project, facts };
  const said = problemShown(problemDecided(about, makeDeciding('problem.dismiss')));
  const back = problemShown(problemDecided(about, makeDeciding('problem.return')));
  assert.deepEqual([said, back], [makeDismissed(), makeDismissed({ returned: true })]);
});

test('AC6: saying that a problem is not one needs a reason; taking it back and switching a check need none', () => {
  const silent = { comment: ' ' };
  const dismiss = makeDeciding('problem.dismiss', { change: makeDecisionChange('problem.dismiss', silent) });
  assert.throws(() => problemDecided(makeDismissed(), dismiss), RefusedError);
  const back = makeDeciding('problem.return', { change: makeDecisionChange('problem.return', silent) });
  const off = makeDeciding('check.off', { change: makeDecisionChange('check.off', silent) });
  assert.deepEqual(
    [problemDecided(makeDismissed(), back).entry.action, checkDecided(CHARTER, off).entry.action],
    ['problem.return', 'check.off'],
  );
});

test('a decision by nobody of the plan is refused', () => {
  const unknown = makeDeciding('check.off', { people: new Set(['dev-1']) });
  assert.throws(() => checkDecided(CHARTER, unknown), { message: 'who enters it is not a person of the plan' });
});

test('AC2, AC3: a milestone may live without a date and a task be shared, never the other way round', () => {
  const [milestone, task] = [makeMilestone(), makeMilestone({ key: 'AC-2', type: 'task' })];
  const deciding = makeDeciding('item.mark');
  const marked = markDecided(milestone, { mark: 'noDate', on: true }, deciding);
  const cleared = markDecided(task, { mark: 'shared', on: false }, deciding);
  const entry = { ...makeDecisionChange('item.mark'), at: '2026-12-03T14:05' };
  assert.deepEqual(
    [marked, cleared],
    [
      { item: 'AC-1', mark: 'noDate', isOn: true, entry },
      { item: 'AC-2', mark: 'shared', isOn: false, entry },
    ],
  );
  assert.throws(() => markDecided(task, { mark: 'noDate', on: true }, deciding), {
    ...{ name: 'RefusedError', message: 'only a milestone lives without a date' },
  });
  assert.throws(() => markDecided(milestone, { mark: 'shared', on: true }, deciding), {
    ...{ name: 'RefusedError', message: 'a milestone is nobody’s to share: mark its tasks' },
  });
});

test('AC3: a milestone is marked by one who changes the plan, a task by one who changes the tasks', () => {
  const task = makeMilestone({ key: 'AC-2', type: 'task' });
  const [ofTasks, ofPlan] = [makeAreas({ chart: 'view' }), makeAreas({ tasks: 'view' })].map((rights) =>
    makeDeciding('item.mark', { rights }),
  );
  assert.ok(ofTasks !== undefined && ofPlan !== undefined);
  assert.throws(
    () => markDecided(makeMilestone(), { mark: 'noDate', on: true }, ofTasks),
    refused('You may not change the milestones of this workspace'),
  );
  assert.throws(
    () => markDecided(task, { mark: 'shared', on: true }, ofPlan),
    refused('You may not change the tasks of this workspace'),
  );
  assert.deepEqual(
    [
      markDecided(makeMilestone(), { mark: 'noDate', on: true }, ofPlan).item,
      markDecided(task, { mark: 'shared', on: true }, ofTasks).item,
    ],
    ['AC-1', 'AC-2'],
  );
});

test('one who sees everything, and edits the plan of one project alone, decides for no other nor for the workspace', () => {
  const [see, edit] = [
    { do: ['see'], whose: 'projects' } as const,
    { do: ['see', 'change'], whose: 'projects' } as const,
  ];
  const ground = { projects: ['site', 'app'].map((id) => ({ id, team: [] })), people: [] };
  const rights = rightsByEach(
    [
      [{ plan: see, settings: { ...edit, whose: 'all' } }, 'all'],
      [{ plan: edit }, ['site']],
    ],
    ground,
  );
  const untied = makeDismissed({ rule: 'overNorm', project: null });
  const closed = refused('You may not edit the chart, so not decide about this');
  assert.throws(() => checkDecided({ ...CHARTER, project: null }, makeDeciding('check.off', { rights })), closed);
  assert.throws(() => problemDecided(untied, makeDeciding('problem.dismiss', { rights })), closed);
  assert.equal(checkDecided(CHARTER, makeDeciding('check.off', { rights })).project, 'site');
});
