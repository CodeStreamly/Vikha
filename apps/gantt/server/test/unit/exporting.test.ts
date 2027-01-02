// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an exported file holds (#260): all its person sees of the workspace, one project with nothing of another, and
 * nothing a right they lack would open.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, WorkspaceExport } from '@vikha/domain';
import { test } from 'vitest';
import { exported, UnknownProjectError } from '../../src/domain/exporting.ts';
import { exportRead } from '../../src/interface/exportFile.ts';
import { makeMovedFrom, makeTwoProjectPlan, makeUnplaced, makeWorkspaceView } from '../exporting.ts';
import { withCard } from '../../src/domain/keepingCards.ts';
import { makeAgreement, makeCardSent, makeCountry, makeKeptCard, makeWeek } from '../cards.ts';
import { makeKeptLink } from '../links.ts';
import { makeLumenWork } from '../work.ts';
import { makeWorkspaceHolidays } from '../workspaces.ts';
import { makePlanCost, makePlanPayment, makeViewer } from '../planning.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** The owner's rights with these areas changed, on these projects. */
function makeRights(areas: Partial<Access['areas']> = {}, projects: Access['projects'] = 'all'): Access {
  return { areas: { ...ROLE_TEMPLATES.owner.areas, ...areas }, projects };
}

/** The file of the plan of two projects (or this one) as Dana with these rights exports it. */
function fileOf(
  access: Access,
  project: string | null = null,
  plan: GanttPlan = makeTwoProjectPlan(),
): WorkspaceExport {
  const from = { plan, view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03T20:15' };
  return exported(from, makeViewer(access, 'dev-1', ['dev-1', 'pm-1', 'dev-9']), project);
}

/** The ids of what a file holds: its projects, tasks, hours' tasks, people and those away. */
function workIn({ plan }: WorkspaceExport): string[][] {
  return [
    plan.projects.map(({ id }) => id),
    plan.items.map(({ key }) => key),
    plan.worklogs.map(({ key }) => key),
    plan.people.map(({ id }) => id),
    plan.timeOff.map(({ person }) => person),
  ];
}

/** The ids of the money a file holds: on the chart, off it, procurements; null when it holds none. */
function moneyIn({ money }: WorkspaceExport): (string | null)[][] | null {
  return money === null ? null : [money.payments, money.unplaced, money.costs].map((all) => all.map(({ id }) => id));
}

test('AC1: the owner’s file of the workspace is marked with its format and holds the work, the money and the settings', () => {
  const file = fileOf(makeRights());
  const { format, version, madeBy, madeAt, project, workspace } = file;
  assert.deepEqual(
    [format, version, madeBy, madeAt, project, workspace],
    ['vikha-export', 1, '1.4.0', '2026-12-03T20:15', null, { name: 'Acme', timezone: 'Europe/Kyiv' }],
  );
  const everyone = ['dev-1', 'pm-1', 'dev-9'];
  assert.deepEqual(workIn(file), [['site', 'app'], ['AC-1', 'AC-9'], ['AC-1', 'AC-9'], everyone, everyone]);
  assert.deepEqual(moneyIn(file), [
    ['P-1', 'P-2'],
    ['P-7', 'P-8', 'P-9'],
    ['C-1', 'C-2', 'C-3'],
  ]);
  assert.deepEqual(file.money?.finance, { reporting: 'USD', rates: { USD: 1, EUR: 1.1 }, paidShare: 0.95 });
  assert.deepEqual([file.plan.asOf, file.plan.taskUrlBase], ['2026-12-03T19:40', '']);
});

test('AC1: a project carries its code and former names, or says it has none, and a person their email when known', () => {
  const two = makeTwoProjectPlan();
  const formerNames = [{ name: 'Draft', until: '2026-11-01' }];
  const named = two.projects.map((one) => (one.id === 'app' ? { ...one, code: 'APP', formerNames } : one));
  const { plan } = fileOf(makeRights(), null, { ...two, projects: named });
  assert.deepEqual(plan.projects, [
    { ...{ id: 'site', name: 'site', priority: 1, team: ['dev-1'] }, code: null, formerNames: [] },
    { ...two.projects[1], code: 'APP', formerNames },
  ]);
  assert.deepEqual(
    plan.people.map(({ email }) => email),
    ['dana@acme.example', null, null],
  );
});

test('a project made in Vikha itself says in the file whose it is and its days, and reads back so', () => {
  const two = makeTwoProjectPlan();
  const own = { own: true, start: '2026-12-07', deadline: null } as const;
  const plan = { ...two, projects: two.projects.map((one) => (one.id === 'app' ? { ...one, ...own } : one)) };
  const file = fileOf(makeRights(), null, plan);
  assert.deepEqual(file.plan.projects[1], { ...two.projects[1], ...own, code: null, formerNames: [] });
  assert.deepEqual(exportRead(JSON.stringify(file)).plan.projects, file.plan.projects);
});

test('#12 AC2: a file names what a colleague agreed to only for one who sees money, a project’s file too', () => {
  const two = makeTwoProjectPlan();
  const plan = { ...two, people: two.people.map((one) => withCard(one, makeKeptCard())) };
  const cardOf = (person: string, access: Access, project: string | null = null): unknown =>
    fileOf(access, project, plan).plan.people.find(({ id }) => id === person)?.card;
  const [whole, open] = [
    { ...makeCardSent(), ...makeAgreement(), log: [] },
    { ...makeCardSent(), log: [] },
  ];
  assert.deepEqual([cardOf('pm-1', makeRights()), cardOf('dev-1', makeRights(), 'site')], [whole, whole]);
  assert.deepEqual(
    [cardOf('pm-1', makeRights({ money: 'none' })), cardOf('pm-1', makeRights({ people: 'none' }))],
    [open, undefined],
  );
});

test('#424 #425 #426: a file says which weeks each person works, whose holidays and how much leave they have, for one who may know', () => {
  const two = makeTwoProjectPlan();
  const [leave, noLeave] = [{ days: 24 }, makeRights({ timeOff: 'view' })];
  const card = makeKeptCard({ weeks: [makeWeek()], countries: [makeCountry()], leave });
  const plan = { ...two, people: two.people.map((one) => withCard(one, card)) };
  const daysOf = (access: Access): unknown =>
    fileOf(access, null, plan).plan.people.map((one) => [one.weeks, one.countries, one.leave]);
  const days = [[makeWeek()], [makeCountry()]];
  const [set, own, unset] = [[...days, undefined], [...days, leave], Array.from({ length: 3 }, () => undefined)];
  assert.deepEqual(
    [daysOf(makeRights()), daysOf(noLeave)],
    [
      [own, own, own],
      [own, set, set],
    ],
  );
  assert.deepEqual(daysOf(makeRights({ people: 'none', load: 'none', timeOff: 'none' })), [own, unset, unset]);
});

test('#434: a person’s photo stays in the workspace: no file names its address', () => {
  const two = makeTwoProjectPlan();
  const people = two.people.map((person) => ({ ...person, picture: `/api/people/${person.id}/picture?v=a` }));
  const { plan } = fileOf(makeRights(), null, { ...two, people });
  assert.deepEqual(
    [plan.people.map(({ id }) => id), JSON.stringify(plan.people).includes('picture')],
    [two.people.map(({ id }) => id), false],
  );
});

test('AC1: the file of the workspace and of one project hold the statuses and types its tasks have', () => {
  const plan = { ...makeTwoProjectPlan(), work: makeLumenWork() };
  const files = [fileOf(makeRights(), null, plan), fileOf(makeRights({ settings: 'none' }), 'site', plan)];
  assert.deepEqual(
    files.map((file) => file.plan.work),
    [makeLumenWork(), makeLumenWork()],
  );
});

test('AC1: a workspace no payment was ever brought into has empty money, not money withheld', () => {
  const plan = makeTwoProjectPlan();
  delete plan.payments;
  delete plan.unplaced;
  delete plan.finance;
  delete plan.costs;
  assert.deepEqual(fileOf(makeRights(), null, plan).money, { finance: null, payments: [], unplaced: [], costs: [] });
  assert.deepEqual(moneyIn(fileOf(makeRights(), 'site', plan)), [[], [], []]);
});

test('#791: a file holds the rates with neither whose they are nor what is offered, and none before there is money', () => {
  const [from, own] = [
    { name: 'Bank', day: '2026-12-03' },
    { reporting: 'USD', paidShare: 0.95 },
  ];
  const offering = { ...own, rates: { USD: 1 }, offered: { PLN: 0.25 }, offeredFrom: { PLN: from } };
  const taken = { ...own, rates: { USD: 1, EUR: 1.15 }, rateSources: { EUR: from }, offered: { PLN: 0.25 } };
  const paid = makeTwoProjectPlan({ finance: offering });
  const costsAlone = makeTwoProjectPlan({ finance: taken, payments: [], unplaced: [] });
  delete costsAlone.paymentsAsOf;
  const undated = { ...costsAlone, payments: paid.payments ?? [], finance: offering };
  const emptied = { ...paid, payments: [], unplaced: [] };
  const held = [paid, undated, emptied, costsAlone, { ...costsAlone, finance: offering }].map(
    (plan) => fileOf(makeRights(), null, { ...plan, costs: [makePlanCost({ currency: 'EUR' })] }).money?.finance,
  );
  const dollars = { ...own, rates: { USD: 1 } };
  assert.deepEqual(held, [dollars, dollars, dollars, { ...own, rates: { USD: 1, EUR: 1.15 } }, null]);
});

test('AC1: the settings carry how the tracker is read, never its account, its token, the calendar or an address', () => {
  assert.deepEqual(fileOf(makeRights()).settings, {
    tracker: {
      site: 'https://acme.example',
      projects: ['ACME'],
      project: 'ACME',
      ...{ prioritiesPage: '42', fields: null, statuses: null },
    },
    ai: null,
    automations: [
      {
        ...{ id: 'auto-1', template: 'weeklyReport', on: true, trigger: 'weekly', action: 'draftReport' },
        ...{ channel: 'inapp', kind: null, project: null },
      },
    ],
    holidays: makeWorkspaceHolidays(),
  });
});

test('AC2: a project’s file holds that project’s work, money and people alone, whoever changed them named, and no settings', () => {
  const file = fileOf(makeRights(), 'site');
  assert.deepEqual(workIn(file), [['site'], ['AC-1'], ['AC-1'], ['dev-1', 'pm-1'], ['dev-1']]);
  assert.deepEqual([moneyIn(file), file.project, file.settings], [[['P-1'], ['P-8'], ['C-1']], 'site', null]);
  const [task] = file.plan.items;
  assert.deepEqual([task?.parent, task?.blockedBy], [null, undefined]);
});

test('AC2: a project’s file holds the links of its tasks, a task of another project closed in them', () => {
  const links = [makeKeptLink({ from: 'AC-9', to: 'AC-1' }), makeKeptLink({ id: 'link-2', from: 'AC-9', to: 'AC-9' })];
  const { plan } = fileOf(makeRights(), 'site', makeTwoProjectPlan({ links }));
  assert.deepEqual(plan.links, [{ ...makeKeptLink({ to: 'AC-1' }), from: null, closed: true, open: true }]);
});

test('AC2: a receivable moved from another project says in the project’s file only who changed it and when', () => {
  const [moved] = fileOf(makeRights(), 'site').money?.unplaced ?? [];
  assert.deepEqual(moved?.log, [
    {
      at: '2026-12-02T10:00',
      by: 'pm-1',
      action: 'payment.edit',
      summary: 'Payment changed',
      comment: '',
      closed: true,
    },
  ]);
  const kept = makeTwoProjectPlan({
    unplaced: [makeUnplaced({ project: 'site', reason: 'noDate', log: [makeMovedFrom('site')] })],
  });
  assert.deepEqual(fileOf(makeRights(), 'site', kept).money?.unplaced[0]?.log, [makeMovedFrom('site')]);
});

test('AC2: a project not seen and one that is not there are refused in the same words', () => {
  const limited = makeRights({}, ['site']);
  const refusal = (project: string) => (error: unknown) =>
    error instanceof UnknownProjectError && error.message === `No project «${project}» among those that may be seen`;
  assert.throws(() => fileOf(limited, 'app'), refusal('app'));
  assert.throws(() => fileOf(limited, 'nowhere'), refusal('nowhere'));
});

test('AC3: without the money right the file holds no money and no invoice task, of the workspace and of a project', () => {
  const plan = makeTwoProjectPlan();
  const invoiced = { ...plan, items: plan.items.map((item) => ({ ...item, invoice: item.key === 'AC-9' })) };
  const access = makeRights({ money: 'none' });
  const [whole, site] = [fileOf(access, null, invoiced), fileOf(access, 'site', invoiced)];
  assert.deepEqual([whole.money, site.money], [null, null]);
  assert.deepEqual([workIn(whole)[1], workIn(site)[1]], [['AC-1'], ['AC-1']]);
  assert.notEqual(fileOf(makeRights({ money: 'view' })).money, null);
});

test('AC3: one who sees the site alone gets nothing of the app or of no project, and no settings', () => {
  const access = makeRights({}, ['site']);
  const [whole, site] = [fileOf(access), fileOf(access, 'site')];
  assert.deepEqual(workIn(whole)[0], ['site']);
  assert.deepEqual([whole.settings, site.settings], [null, null]);
  assert.deepEqual(
    [moneyIn(whole), moneyIn(site)],
    [
      [['P-1'], ['P-8'], ['C-1']],
      [['P-1'], ['P-8'], ['C-1']],
    ],
  );
});

test('AC3: without the settings right the file holds no settings; with a look at them it does', () => {
  const [none, view] = [fileOf(makeRights({ settings: 'none' })), fileOf(makeRights({ settings: 'view' }))];
  assert.deepEqual([none.settings, view.settings?.tracker.projects], [null, ['ACME']]);
});

test('AC3: a project’s file says why somebody is away only to one who may know it, themselves always', () => {
  const plan = makeTwoProjectPlan({
    payments: [makePlanPayment()],
    costs: [makePlanCost({ owner: 'pm-1' })],
  });
  const notes = (access: Access) => fileOf(access, 'site', plan).plan.timeOff.map(({ person, note }) => [person, note]);
  assert.deepEqual(
    [notes(makeRights({ timeOff: 'view' })), notes(makeRights()), notes(makeRights({ timeOff: 'none', load: 'none' }))],
    [
      [
        ['dev-1', 'Sick'],
        ['pm-1', ''],
      ],
      [
        ['dev-1', 'Sick'],
        ['pm-1', 'Sick'],
      ],
      [['dev-1', 'Sick']],
    ],
  );
});

test('AC3: a part added to the plan with no rule of its own reaches no file', () => {
  const plan = Object.assign(makeTwoProjectPlan(), { charters: [{ project: 'site', state: 'draft' as const }] });
  const file = fileOf(makeRights(), null, plan);
  const parts = ['asOf', 'items', 'links', 'people', 'projects', 'taskUrlBase', 'timeOff', 'worklogs'];
  assert.deepEqual(Object.keys(file.plan).sort(), parts);
});

test('a person of whom nothing was set has no empty card, weeks, countries or leave in the file', () => {
  const { plan } = fileOf(makeRights());
  assert.deepEqual(
    plan.people.map((person) => Object.keys(person).sort()),
    Array.from({ length: 3 }, () => ['email', 'id', 'name', 'norm', 'short']),
  );
});
