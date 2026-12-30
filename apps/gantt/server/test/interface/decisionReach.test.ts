// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deciding about the problems from the page: a check switched off, a problem that is not one and a mark on a task, each
 * kept by the person it comes from, seen by the whole team, and refused to one who may not decide or see it: what is of
 * no single project to one who does not see every project, whichever way they ask.
 *
 * @remarks
 * Dana (`dev-1`) signs in (`test/grantPeople.ts`), Nadia owning the copy. The plan was built on 3 Dec 2026 and the
 * copy's clock reads the 4th.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { marksNow } from '../../src/domain/keysNow.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import { makeCheckDecision, makeDecisionChange, makeDismissed, MemoryDecisions } from '../decisions.ts';
import { danasClientOver, fromDana, toldBy, type DanasClient } from '../grantPeople.ts';
import { makeEmptyPlan, makeMilestone, makePeopleAway } from '../planning.ts';

/** The facts the site's late task rests on. */
const LATE = 'due=2026-12-01;status=To Do';

/** The site's and the app's late tasks, neither begun, with Dana and Pat on the plan. */
function makeLate(): GanttPlan {
  const task = { type: 'task', cat: 'todo', status: 'To Do', due: '2026-12-01' } as const;
  return makeEmptyPlan({
    ...makePeopleAway(['dev-1', 'pm-1']),
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [makeMilestone(task), makeMilestone({ ...task, key: 'AC-2', project: 'app' })],
  });
}

/** The site's late task and Dana's fifty hours on the site in the week of 14 Dec 2026, more than her week holds. */
function makeOverNorm(): GanttPlan {
  const task = { type: 'task', cat: 'todo', status: 'To Do' } as const;
  const week = { start: '2026-12-14', due: '2026-12-18', assignee: 'dev-1', estimate: 50 };
  const items = [makeMilestone({ ...task, due: '2026-12-01' }), makeMilestone({ ...task, key: 'AC-3', ...week })];
  return makeEmptyPlan({ ...makePeopleAway(['dev-1', 'pm-1']), items });
}

/** Dana's client over this plan with what was decided put into it, Dana kept as given: a manager unless said. */
async function deciding(
  dana: Partial<WorkspaceMember> = { role: 'manager', access: { projects: 'all' } },
  decisions = new MemoryDecisions(),
  made = makeLate,
): Promise<DanasClient & { readonly decisions: MemoryDecisions }> {
  const last = async () => {
    const { checks, dismissed, marks } = await decisions.all();
    return {
      plan: { ...made(), checks: [...checks], dismissed: [...dismissed], marks: marksNow(marks, (key) => key) },
      notes: [],
    };
  };
  return { ...(await danasClientOver(last, dana, { decisions })), decisions };
}

/** What Dana is answered to this decision. */
async function sent(dana: DanasClient, path: string, body: object): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(posted(`/api/problems${path}`, body))));
}

/** The plan Dana opens, with the ids of all its problems. */
async function opened(dana: DanasClient): Promise<readonly [GanttPlan, string[]]> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const plan = z.custom<GanttPlan>((value) => typeof value === 'object');
  const found = z.object({ plan, problems: z.array(z.object({ id: z.string() })) }).parse(answer);
  return [found.plan, found.problems.map(({ id }) => id)];
}

/** Dana's decision as answered: made at the copy's minute, with the reason the page sent. */
const DANAS = { by: 'dev-1', at: 'now in Europe/Kyiv', comment: 'agreed with the client' };

test('AC5: a check switched off is recorded by who sent it, and the page is told of it beside every problem', async () => {
  const dana = await deciding();
  const check = { rule: 'overdue', project: 'site' };
  const [status, answer] = await sent(dana, '/checks', { check, change: makeDecisionChange('check.off') });
  const [plan, problems] = await opened(dana);
  assert.deepEqual([status, answer], [200, { check: { ...check, on: false, ...DANAS } }]);
  assert.deepEqual([plan.checks, problems], [[{ ...check, on: false, ...DANAS }], ['overdue:AC-1', 'overdue:AC-2']]);
});

test('AC6: a problem said not to be one is kept with the facts the server found, and may be taken back once', async () => {
  const dana = await deciding();
  const problem = { id: 'overdue:AC-1', facts: LATE };
  const said = await sent(dana, '', { problem, change: makeDecisionChange('problem.dismiss') });
  const back = { problem: { id: problem.id }, change: makeDecisionChange('problem.return') };
  const about = { ...problem, rule: 'overdue', project: 'site' };
  assert.deepEqual(
    [said, await sent(dana, '', back), await sent(dana, '', back)],
    [
      [200, { problem: { ...about, returned: false, ...DANAS } }],
      [200, { problem: { ...about, returned: true, ...DANAS } }],
      [404, { error: 'no problem overdue:AC-1 on the chart' }],
    ],
  );
});

test('AC6: of two problems said not to be one, the one taken back is told with its own facts', async () => {
  const second = makeDismissed({ id: 'overdue:AC-2', project: 'app', facts: LATE });
  const kept = { dismissed: [makeDismissed({ facts: LATE }), second] };
  const dana = await deciding(undefined, new MemoryDecisions(kept));
  const back = { problem: { id: 'overdue:AC-1' }, change: makeDecisionChange('problem.return') };
  const about = { id: 'overdue:AC-1', rule: 'overdue', project: 'site', facts: LATE };
  assert.deepEqual(await sent(dana, '', back), [200, { problem: { ...about, returned: true, ...DANAS } }]);
});

test('AC6: a problem said not to be one that is no longer found cannot be taken back', async () => {
  const kept = { dismissed: [makeDismissed({ id: 'overdue:AC-7' })] };
  const dana = await deciding(undefined, new MemoryDecisions(kept));
  const back = { problem: { id: 'overdue:AC-7' }, change: makeDecisionChange('problem.return') };
  const refusal = [404, { error: 'no problem overdue:AC-7 on the chart' }];
  assert.deepEqual([await sent(dana, '', back), dana.decisions.told], [refusal, []]);
});

test('AC6: a problem that changed since the page read it is not taken off the list', async () => {
  const dana = await deciding();
  const problem = { id: 'overdue:AC-1', facts: 'due=2026-11-01;status=To Do' };
  const answer = await sent(dana, '', { problem, change: makeDecisionChange('problem.dismiss') });
  const error = 'This problem changed since you opened it. Look at it again, then decide.';
  assert.deepEqual([answer, dana.decisions.told], [[409, { error }], []]);
});

test('AC3: a task marked as shared is shown so, and cleared when the mark is taken off', async () => {
  const dana = await deciding();
  const marked = async (on: boolean): Promise<unknown> => {
    const mark = { key: 'AC-1', mark: 'shared', on };
    const answer = await sent(dana, '/marks', { mark, change: makeDecisionChange('item.mark', { comment: '' }) });
    return [answer, (await opened(dana))[0].marks];
  };
  assert.deepEqual(
    [await marked(true), await marked(false)],
    [
      [[200, { mark: { key: 'AC-1', mark: 'shared', on: true } }], { 'AC-1': { shared: true } }],
      [[200, { mark: { key: 'AC-1', mark: 'shared', on: false } }], {}],
    ],
  );
});

test('#816 AC4: a task and a problem called by a key the task had are decided about by the key it has', async () => {
  const [site, app] = makeLate().items;
  assert.ok(site !== undefined && app !== undefined);
  const renumbered = (): GanttPlan => ({ ...makeLate(), items: [{ ...site, formerKeys: ['OLD-1'] }, app] });
  const dana = await deciding(undefined, undefined, renumbered);
  const problem = { id: 'overdue:OLD-1', facts: LATE };
  const mark = { key: 'OLD-1', mark: 'shared', on: true };
  const dismissed = await sent(dana, '', { problem, change: makeDecisionChange('problem.dismiss') });
  const marked = await sent(dana, '/marks', { mark, change: makeDecisionChange('item.mark') });
  assert.partialDeepStrictEqual(dismissed, [200, { problem: { id: 'overdue:AC-1' } }]);
  assert.deepEqual(marked, [200, { mark: { ...mark, key: 'AC-1' } }]);
});

test('what a manager of the site alone does not see is not there: the app, its problem and its task', async () => {
  const dana = await deciding({ role: 'manager', access: { projects: ['site'] } });
  const check = { check: { rule: 'overdue', project: 'app' }, change: makeDecisionChange('check.off') };
  const problem = { problem: { id: 'overdue:AC-2' }, change: makeDecisionChange('problem.dismiss') };
  const mark = { mark: { key: 'AC-2', mark: 'shared', on: true }, change: makeDecisionChange('item.mark') };
  assert.deepEqual(
    [await sent(dana, '/checks', check), await sent(dana, '', problem), await sent(dana, '/marks', mark)],
    [
      [404, { error: 'no project app on the chart' }],
      [404, { error: 'no problem overdue:AC-2 on the chart' }],
      [404, { error: 'no task AC-2 on the chart' }],
    ],
  );
  assert.deepEqual(dana.decisions.told, []);
});

test('a member who may only see the chart and the tasks decides nothing', async () => {
  const dana = await deciding({ role: 'member', access: { areas: { tasks: 'view' } } });
  const check = { check: { rule: 'overdue', project: 'site' }, change: makeDecisionChange('check.off') };
  const problem = { problem: { id: 'overdue:AC-1' }, change: makeDecisionChange('problem.dismiss') };
  const mark = { mark: { key: 'AC-1', mark: 'shared', on: true }, change: makeDecisionChange('item.mark') };
  const answers = [await sent(dana, '/checks', check), await sent(dana, '', problem), await sent(dana, '/marks', mark)];
  assert.deepEqual([answers.map(([status]) => status), dana.decisions.told], [[403, 403, 403], []]);
});

test('one who is told of no decision is sent the problems that are left, with no word that there were others', async () => {
  const kept = { checks: [makeCheckDecision({ rule: 'overdue' })], dismissed: [makeDismissed({ id: 'x' })] };
  const outside = { role: 'member', access: { areas: { people: 'none' } } } as const;
  const [plan, problems] = await opened(await deciding(outside, new MemoryDecisions(kept)));
  assert.deepEqual([plan.checks, plan.dismissed, problems], [[], [], ['overdue:AC-2']]);
});

test('one told of no decision reads a week over the norm without the hours of a project its check is off for', async () => {
  const kept = { checks: [makeCheckDecision({ rule: 'overNorm' })] };
  const outside = { role: 'member', access: { areas: { people: 'none' } } } as const;
  const [plan, problems] = await opened(await deciding(outside, new MemoryDecisions(kept), makeOverNorm));
  assert.deepEqual([plan.checks, problems], [[], ['overdue:AC-1']]);
});

test('AC6: a problem nobody said is not one cannot be taken back', async () => {
  const back = { problem: { id: 'overdue:AC-1' }, change: makeDecisionChange('problem.return') };
  assert.equal((await sent(await deciding(), '', back))[0], 404);
});

test('a decision of another shape is refused before anything is read', async () => {
  const dana = await deciding();
  const change = makeDecisionChange('check.off');
  const bodies = [
    { check: { rule: 'nosuch', project: 'site' }, change },
    { check: { rule: 'overdue', project: '' }, change },
    { check: { rule: 'overdue', project: 'site' }, change: makeDecisionChange('problem.dismiss') },
  ];
  const answers = await Promise.all(bodies.map((body) => sent(dana, '/checks', body)));
  assert.deepEqual([answers.map(([status]) => status), dana.decisions.told], [[400, 400, 400], []]);
});

/** A manager who edits the settings, limited to the site. */
const OF_THE_SITE = { role: 'manager', access: { projects: ['site'], areas: { settings: 'edit' } } } as const;

/** Dana's week over her norm, which is of no project, as the plan of {@link makeOverNorm} tells it. */
const WEEK = {
  id: 'overNorm:dev-1:20801',
  rule: 'overNorm',
  project: null,
  facts: 'norm=40;planned=50;week=2026-12-14',
};

/** What one who does not see every project is told of a check of the whole workspace, and of a problem of no project. */
const NOT_THEIRS = [
  'Only a person who sees every project decides about a check of the whole workspace',
  'Only a person who sees every project decides about a problem of no single project',
] as const;

test('a person limited to the site who edits the settings switches no check of the whole workspace off or on', async () => {
  const dana = await deciding(OF_THE_SITE);
  const check = { rule: 'overdue', project: null };
  const answers = [
    await sent(dana, '/checks', { check, change: makeDecisionChange('check.off') }),
    await sent(dana, '/checks', { check, change: makeDecisionChange('check.on') }),
  ];
  assert.deepEqual([answers, dana.decisions.told], [Array(2).fill([403, { error: NOT_THEIRS[0] }]), []]);
});

test('a person limited to the site takes no problem of no project off the list, and brings none back', async () => {
  const [open, gone] = [
    await deciding(OF_THE_SITE, new MemoryDecisions(), makeOverNorm),
    await deciding(OF_THE_SITE, new MemoryDecisions({ dismissed: [makeDismissed(WEEK)] }), makeOverNorm),
  ];
  const problem = { id: WEEK.id };
  const answers = [
    await sent(open, '', { problem, change: makeDecisionChange('problem.dismiss') }),
    await sent(gone, '', { problem, change: makeDecisionChange('problem.return') }),
  ];
  assert.deepEqual(answers, Array(2).fill([403, { error: NOT_THEIRS[1] }]));
  assert.deepEqual([open.decisions.told, gone.decisions.told], [[], []]);
});

test('a person limited to the site decides about its checks and its problems', async () => {
  const dana = await deciding(OF_THE_SITE, new MemoryDecisions(), makeOverNorm);
  const check = { check: { rule: 'overNorm', project: 'site' }, change: makeDecisionChange('check.off') };
  const problem = { problem: { id: 'overdue:AC-1' }, change: makeDecisionChange('problem.dismiss') };
  const statuses = [(await sent(dana, '/checks', check))[0], (await sent(dana, '', problem))[0]];
  const { checks, dismissed } = await dana.decisions.all();
  assert.deepEqual(
    [statuses, [...checks, ...dismissed].map(({ project }) => project)],
    [
      [200, 200],
      ['site', 'site'],
    ],
  );
});

test('one who sees every project and edits the settings decides about a check and a problem of no single project', async () => {
  const everything = { role: 'manager', access: { areas: { settings: 'edit' } } } as const;
  const dana = await deciding(everything, new MemoryDecisions(), makeOverNorm);
  const check = { check: { rule: 'overdue', project: null }, change: makeDecisionChange('check.off') };
  const problem = { problem: { id: WEEK.id }, change: makeDecisionChange('problem.dismiss') };
  assert.deepEqual(
    [await sent(dana, '/checks', check), await sent(dana, '', problem)],
    [
      [200, { check: { rule: 'overdue', project: null, on: false, ...DANAS } }],
      [200, { problem: { ...WEEK, returned: false, ...DANAS } }],
    ],
  );
});

test('an agent of a person limited to the site is refused as they are, and nothing is kept', async () => {
  const dana = await deciding(OF_THE_SITE, new MemoryDecisions(), makeOverNorm);
  const why = { by: 'dev-1', comment: 'agreed with the client' };
  const told = [
    await toldBy(dana, 'switch_check', { rule: 'overdue', project: null, to: 'off', ...why }),
    await toldBy(dana, 'dismiss_problem', { problem: WEEK.id, ...why }),
  ];
  assert.deepEqual([told, dana.decisions.told], [NOT_THEIRS, []]);
});
