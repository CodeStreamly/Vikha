// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems each person is answered: one list, opened on the page, refreshed there, read and refreshed by their AI
 * client, and the very list the page would find by itself in the plan they may see.
 *
 * @remarks
 * Dana (`dev-1`) signs in and allows the Acme Agent (`test/grantPeople.ts`). The plan was built on 3 Dec 2026 and the copy's
 * clock reads the 4th, the day the page draws it on.
 */
import assert from 'node:assert/strict';
import { problemSettingsOf, problemsOf, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { besideDesigned } from '../designAhead.ts';
import { danasPlanClient, planAnswers, toldBy } from '../grantPeople.ts';
import { makeEmptyPlan, makeMilestone, makePeopleAway, makePlanPayment } from '../planning.ts';

/** What an answer holds of the plan and its problems. */
const FOUND = z.object({
  plan: z.custom<GanttPlan>((value) => typeof value === 'object'),
  problems: z.array(z.looseObject({ id: z.string() })),
});

/** Work past its day on the site and on the app, more hours of Dana's than her week holds, and the app's late payment. */
function makeTroubled(): GanttPlan {
  const task = { type: 'task', cat: 'todo', status: 'To Do' } as const;
  return makeEmptyPlan({
    ...makePeopleAway(['dev-1', 'pm-1']),
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeMilestone({ ...task, due: '2026-12-01' }),
      makeMilestone({ ...task, key: 'AC-2', project: 'app', due: '2026-12-02' }),
      makeMilestone({ ...task, key: 'AC-3', start: '2026-12-14', due: '2026-12-18', assignee: 'dev-1', estimate: 50 }),
    ],
    finance: { reporting: 'EUR', rates: {}, paidShare: 0.95 },
    payments: [makePlanPayment({ project: 'app' })],
  });
}

/** What Dana with these rights is answered: the page opened and refreshed, `read_plan` and `refresh_plan`. */
async function answers(rights: Parameters<typeof danasPlanClient>[1]): Promise<z.infer<typeof FOUND>[]> {
  const client = await danasPlanClient(makeTroubled(), rights);
  return (await planAnswers(client)).map((answer) => FOUND.parse(answer));
}

/** The people asked for, their rights, and the problems they are told. */
const PEOPLE = [
  [
    'one with every area',
    { access: { areas: { money: 'view' } } },
    ['overdue:AC-1', 'overdue:AC-2', 'overNorm:dev-1:20801', 'payUnconfirmed:P-1'],
  ],
  ['one without the money area', { role: 'member' }, ['overdue:AC-1', 'overdue:AC-2', 'overNorm:dev-1:20801']],
  ['one limited to the site', { access: { projects: ['site'] } }, ['overdue:AC-1', 'overNorm:dev-1:20801']],
] as const;

for (const [who, rights, problems] of PEOPLE) {
  test(`AC1: ${who} reads the same problems on the page and through their AI client, as many as the page finds`, async () => {
    const found = await answers(rights);
    const ids = found.map((answer) => answer.problems.map(({ id }) => id));
    assert.deepEqual(ids, [problems, problems, problems, problems]);
    const [opened] = found;
    assert.ok(opened);
    const { ours, designed } = besideDesigned({ ...opened.plan, today: '2026-12-04' }, {}, opened.problems);
    assert.deepEqual(ours, designed);
  });
}

test('#403: a week is over the norm by the hours a month Settings gives, as the page’s own rules find it', () => {
  const plan = { ...makeTroubled(), today: '2026-12-04' };
  const kept = [300, 100].map((hours) => ({ people: { 'dev-1': { hours } } }));
  const found = kept.map((settings) => problemsOf(plan, problemSettingsOf(settings)));
  const beside = kept.map((settings, at) => besideDesigned(plan, settings, found[at] ?? []));
  assert.deepEqual(
    found.map((problems) => problems.filter(({ rule }) => rule === 'overNorm').map(({ args }) => args['norm'])),
    [[], [22]],
  );
  assert.deepEqual(
    beside.map(({ ours }) => ours),
    beside.map(({ designed }) => designed),
  );
});

test('a refresh in short says how many problems the plan has, the same as the plan lists', async () => {
  const client = await danasPlanClient(makeTroubled(), { access: { projects: ['site'] } });
  const summary: unknown = JSON.parse(await toldBy(client, 'refresh_plan', { answer: 'summary' }));
  assert.equal(z.object({ problemCount: z.number() }).parse(summary).problemCount, 2);
});

test('a filter keeps the problems of what it keeps, and says how many it left out among those the person may see', async () => {
  const client = await danasPlanClient(makeTroubled(), { access: { projects: ['site'] } });
  const answer: unknown = JSON.parse(await toldBy(client, 'read_plan', { overdue: true }));
  const { problems, filter } = FOUND.extend({ filter: z.object({ leftOut: z.unknown() }) }).parse(answer);
  assert.deepEqual([problems.map(({ id }) => id), filter.leftOut], [['overdue:AC-1'], { items: 1, problems: 1 }]);
});
