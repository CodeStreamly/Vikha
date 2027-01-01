// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the plan through the use case: whole as before without a filter, and with one only what is asked for among
 * what the asker may see, so that neither the counts nor the reasons tell of a project, person or task they may not.
 *
 * @remarks
 * The plan was built on 3 Dec 2026 and is read on the 4th, so a task due on the 3rd is overdue only by the clock.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, Problem, TaskChange, UnplacedPayment } from '@vikha/domain';
import { test } from 'vitest';
import type { AskedAgain } from '../../src/application/author.ts';
import { leftToAct, readPlan, refreshPlan, refreshSummary } from '../../src/application/planReading.ts';
import type { PlanAsk } from '../../src/domain/planAsk.ts';
import type { Built } from '../../src/domain/seen.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEmptyPlan, makeMilestone, makePlanCost, makePlanPayment } from '../planning.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { makeRights, rightsOn } from '../rights.ts';
import type { Rights } from '../../src/domain/rights.ts';

/** The owner's rights over the site alone. */
const SITE_ONLY = rightsOn(['site']);

/** Dana's, every right on every project. */
const DANAS = makeRights({ role: 'owner', person: 'dev-1' });

/** A receivable of no project of the plan, due by contract on 20 Dec 2026. */
function makeLost(): UnplacedPayment {
  const owed = { amount: 5, currency: 'USD', dueByContract: '2026-12-20' };
  return { id: 'P-7', label: 'Lost', title: 'Lost', ...owed, received: [], reason: 'noProject' };
}

/** Dana's late task and Pat's on the site, and Dana's on the app, with the payments of both and their problems. */
function makeBuilt(over: Partial<GanttPlan> = {}): Built {
  const plan = makeEmptyPlan({
    historyStart: '2026-11-01',
    people: [
      { id: 'dev-1', name: 'Dana', short: 'D', norm: 30 },
      { id: 'pm-1', name: 'Pat', short: 'P', norm: 40 },
    ],
    projects: ['site', 'app'].map((id) => ({ id, name: `Acme ${id}`, priority: 1, team: [] })),
    items: [
      makeMilestone({ assignee: 'dev-1', due: '2026-12-03' }),
      makeMilestone({ key: 'AC-2', assignee: 'pm-1' }),
      makeMilestone({ key: 'AC-3', formerKeys: ['OLD-3'], assignee: 'dev-1', project: 'app' }),
    ],
    payments: [makePlanPayment(), makePlanPayment({ id: 'P-2', project: 'app' })],
    costs: [makePlanCost({ owner: 'dev-1' })],
    ...over,
  });
  const notes = ['Payments: P-1: AC-9 is not among the tasks', 'Payments: P-2: AC-8 is not among the tasks'];
  return { plan, notes: [...notes, 'Payments: P-7: nothing to receive', 'Priorities not read: Payments: P-9: down'] };
}

/** A copy whose shared settings nobody has saved. */
const settings = { read: () => Promise.resolve(null) };

/** This field of a task changed by pm-1 on 2 Dec 2026. */
function makeReworded(field: 'title' | 'description'): TaskChange {
  const why = { by: 'pm-1', at: '2026-12-02T10:00', comment: null };
  return { field, from: 'Site', to: 'Shop', ...why };
}

/** What this ask answers one with these rights, known by this email (Dana's unless given; null: the owner, nobody). */
function asked(ask: PlanAsk, rights: Rights = OWNERS_RIGHTS, email: string | null = makeEmail()) {
  const copy = { held: () => makeKeptWorkspace(), team: async () => teamFrom(makeSeedTeam()) };
  const plans = { last: () => Promise.resolve(makeBuilt()) };
  return readPlan({ plans, copy, clock: { today: () => '2026-12-04' }, settings }, ask, { rights, email });
}

/** The keys of the tasks this ask answers with, how many tasks were left out, and what is not known. */
async function tasksRead(...ask: Parameters<typeof asked>): Promise<unknown[]> {
  const { plan, filter } = await asked(...ask);
  return [plan.items.map(({ key }) => key), filter?.leftOut.items, filter?.unknown];
}

/** The one problem of that plan: Dana's milestone, due the day before the plan is read. */
function makeOverdue(): Problem {
  const args = { due: '2026-12-03', status: 'In Progress' };
  return { id: 'overdue:AC-1', rule: 'overdue', msg: 'overdue', key: 'AC-1', project: 'site', args };
}

test('without a filter the plan is answered as it was, with nothing said of filters', async () => {
  const [whole, unasked] = [await asked({}), await asked({ mine: false, overdue: false })];
  const late = makeOverdue();
  assert.deepEqual(
    [whole, unasked],
    [
      { ...makeBuilt(), problems: [late] },
      { ...makeBuilt(), problems: [late] },
    ],
  );
});

test('a project, by its id or its name in any case, comes with its tasks, its payments and their problems', async () => {
  const [byId, byName] = [await asked({ projects: ['site'] }), await asked({ projects: ['ACME Site'] })];
  assert.deepEqual(byName, byId);
  assert.deepEqual(
    [byId.plan.items.map(({ key }) => key), byId.plan.payments?.map(({ id }) => id), byId.notes, byId.filter],
    [
      ['AC-1', 'AC-2'],
      ['P-1'],
      ['Payments: P-1: AC-9 is not among the tasks', 'Priorities not read: Payments: P-9: down'],
      { applied: { projects: ['site'] }, leftOut: { items: 1, payments: 1, costs: 0, problems: 0 }, unknown: [] },
    ],
  );
});

test('the problem of a receivable the chart could not place comes with it', async () => {
  const built = makeBuilt({ unplaced: [makeLost()] });
  const copy = { held: () => null, team: async () => teamFrom(makeSeedTeam()) };
  const sources = {
    plans: { last: () => Promise.resolve(built) },
    copy,
    clock: { today: () => '2026-12-04' },
    settings,
  };
  const { notes } = await readPlan(sources, { from: '2026-12-20' }, { rights: OWNERS_RIGHTS, email: null });
  assert.deepEqual(notes, ['Payments: P-7: nothing to receive', 'Priorities not read: Payments: P-9: down']);
});

test('a problem of every payment stays with a filter that keeps none of them', async () => {
  const none = 'Payments: none imported yet; the chart shows no payments';
  const copy = { held: () => null, team: async () => teamFrom(makeSeedTeam()) };
  const plans = { last: () => Promise.resolve({ plan: makeEmptyPlan(), notes: [none] }) };
  const sources = { plans, copy, clock: { today: () => '2026-12-04' }, settings };
  const { notes } = await readPlan(sources, { task: 'AC-1' }, { rights: OWNERS_RIGHTS, email: null });
  assert.deepEqual(notes, [none]);
});

test('what is overdue is told by the clock, not by the day the plan was built', async () => {
  assert.deepEqual(await tasksRead({ overdue: true }), [['AC-1'], 2, []]);
});

test('my tasks are those of the person who asks, beside those of the people named', async () => {
  assert.deepEqual(
    [await tasksRead({ mine: true }, DANAS), await tasksRead({ mine: true, people: ['pm-1'] }, DANAS)],
    [
      [['AC-1', 'AC-3'], 1, []],
      [['AC-1', 'AC-2', 'AC-3'], 0, []],
    ],
  );
});

test('one who is not on the plan has no tasks of their own, and is told why', async () => {
  const why = 'The person asking is not on the plan, so nothing on it is theirs';
  const { plan, filter } = await asked({ mine: true }, OWNERS_RIGHTS, null);
  assert.deepEqual(
    [plan.items, filter],
    [[], { applied: { people: [] }, leftOut: { items: 3, payments: 2, costs: 1, problems: 1 }, unknown: [why] }],
  );
});

test('a task is found by its key in any case', async () => {
  const { plan, filter } = await asked({ task: 'ac-2' });
  assert.deepEqual(
    [plan.items.map(({ key }) => key), filter?.applied, filter?.unknown],
    [['AC-2'], { task: 'AC-2' }, []],
  );
});

test('what nothing is known by answers an empty plan with the reason; beside what is known, only the reason', async () => {
  const none = await asked({ projects: ['Nope'], people: ['nobody'], task: 'AC-99' });
  assert.deepEqual(
    [none.plan.items, none.plan.projects, none.plan.people, none.plan.payments, none.filter],
    [
      ...[[], [], [], []],
      {
        applied: { projects: [], people: [], task: 'AC-99' },
        leftOut: { items: 3, payments: 2, costs: 1, problems: 1 },
        unknown: [
          'No project «Nope» among those that may be seen',
          'No person «nobody» among those that may be seen',
          'No task «AC-99» among those that may be seen',
        ],
      },
    ],
  );
  assert.deepEqual(await tasksRead({ projects: ['Nope', 'app'] }), [
    ['AC-3'],
    2,
    ['No project «Nope» among those that may be seen'],
  ]);
});

test('one limited to the site is told of the app and its task as of what does not exist, and never counts them', async () => {
  assert.deepEqual(
    [
      await tasksRead({ projects: ['app'] }, SITE_ONLY),
      await tasksRead({ projects: ['Acme app'] }, SITE_ONLY),
      await tasksRead({ task: 'AC-3' }, SITE_ONLY),
      await tasksRead({ people: ['dev-1'] }, SITE_ONLY),
    ],
    [
      [[], 2, ['No project «app» among those that may be seen']],
      [[], 2, ['No project «Acme app» among those that may be seen']],
      [[], 2, ['No task «AC-3» among those that may be seen']],
      [['AC-1'], 1, []],
    ],
  );
});

test('#816 AC4: a task is found by a key it had, only by one who sees it', async () => {
  const unknown = 'No task «old-3» among those that may be seen';
  assert.deepEqual(await tasksRead({ task: 'old-3' }), [['AC-3'], 2, []]);
  assert.deepEqual(await tasksRead({ task: 'old-3' }, SITE_ONLY), [[], 2, [unknown]]);
});

test('without the money area a filtered plan holds no payment and counts none', async () => {
  const { plan, notes, filter } = await asked({ projects: ['site'] }, makeRights({ role: 'member' }));
  assert.deepEqual(
    [plan.payments, plan.costs, notes, filter?.leftOut],
    [undefined, undefined, ['Priorities not read: Payments: P-9: down'], { items: 1, problems: 0 }],
  );
});

test('a period that ends before it starts is refused; one of a single day is not', async () => {
  await assert.rejects(asked({ from: '2026-12-02', to: '2026-12-01' }), {
    name: 'RefusedError',
    message: 'The period ends before it starts: 2026-12-02 to 2026-12-01',
  });
  assert.deepEqual((await tasksRead({ from: '2026-12-10', to: '2026-12-10' }))[0], ['AC-2', 'AC-3']);
});

/** One with these rights, asked who they are once the pull has ended. */
function askedAs(rights: Rights): AskedAgain {
  return () => Promise.resolve({ rights, email: null });
}

/** A reading before and the one a refresh brings: one task renamed, one new, two gone; and the copy that knows Dana. */
function makeRefresh() {
  const items = [makeMilestone({ title: 'Launched' }), makeMilestone({ key: 'AC-9' })];
  const [before, after] = [makeBuilt(), makeBuilt({ asOf: '2026-12-04T10:00', items })];
  const plans = { last: () => Promise.resolve(before), refresh: () => Promise.resolve(after) };
  const copy = { held: () => null, team: async () => teamFrom(makeSeedTeam()) };
  return { after, sources: { plans, copy, clock: { today: () => '2026-12-11' }, settings } };
}

test('a refresh sums up what came among what the asker may see, against the reading before it', async () => {
  const { after, sources } = makeRefresh();
  const summed = (rights: Rights) => refreshSummary(sources, askedAs(rights));
  assert.deepEqual(
    [await summed(OWNERS_RIGHTS), await summed(SITE_ONLY)],
    [
      {
        ...{ readAt: '2026-12-04T10:00', items: 2, notes: after.notes, problemCount: 2 },
        sinceLastRead: { added: 1, changed: 1, removed: 2 },
      },
      {
        ...{
          readAt: '2026-12-04T10:00',
          items: 2,
          notes: ['Priorities not read: Payments: P-9: down'],
          problemCount: 2,
        },
        sinceLastRead: { added: 1, changed: 1, removed: 1 },
      },
    ],
  );
});

test('a refresh answers the plan it brought, narrowed to what the asker may see', async () => {
  const { after, sources } = makeRefresh();
  const { plan, notes, problems } = await refreshPlan(sources, askedAs(SITE_ONLY));
  const whole = await refreshPlan(sources, askedAs(OWNERS_RIGHTS));
  assert.deepEqual(whole, { ...after, problems });
  assert.deepEqual(
    problems.map(({ id }) => id),
    ['overdue:AC-1', 'overdue:AC-9'],
  );
  assert.deepEqual(
    [plan.projects.map(({ id }) => id), notes],
    [['site'], ['Priorities not read: Payments: P-9: down']],
  );
});

test('a refresh that read only a part says so to anyone, and names no project', async () => {
  const { after, sources } = makeRefresh();
  const sync = { source: 'Board', timezone: 'Europe/Kyiv', failure: 'part', error: 'part' } as const;
  const refresh = () => Promise.resolve({ ...after, plan: { ...after.plan, sync } });
  const part = { ...sources, plans: { ...sources.plans, refresh } };
  const { notes } = await refreshSummary(part, askedAs(SITE_ONLY));
  assert.deepEqual(notes, [
    'Priorities not read: Payments: P-9: down',
    'Some of the chosen projects could not be read; the others are up to date',
  ]);
});

test('an agent reads a task without its description, then or now, and without what is said on it', () => {
  const at = '2026-12-02T10:00';
  const [told, moved] = [makeReworded('description'), makeReworded('title')];
  const comments = [{ id: 'c-1', by: 'pm-1', at, text: 'Ready?' }];
  const { plan } = makeBuilt({ items: [makeMilestone({ description: 'Plans', comments, history: [told, moved] })] });
  const [item] = leftToAct({ plan, notes: [], problems: [] }).plan.items;
  assert.deepEqual(item, makeMilestone({ history: [moved] }));
});
