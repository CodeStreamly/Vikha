// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The exported file read back (#260): every field a record really has is kept, one nobody named is dropped, and a file
 * of another format or version is refused.
 */
import assert from 'node:assert/strict';
import {
  TIME_OFF_LINE_KINDS,
  type GanttPayment,
  type GanttPlan,
  type LinkChange,
  type WorkspaceExport,
} from '@vikha/domain';
import { test } from 'vitest';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { exported } from '../../src/domain/exporting.ts';
import { linesOf } from '../../src/domain/taskLines.ts';
import { without } from '../../src/domain/recording.ts';
import { sourcedOwn } from '../../src/domain/sourcedOwn.ts';
import { exportRead } from '../../src/interface/exportFile.ts';
import { makeMovedFrom, makeTwoProjectPlan, makeWorkspaceView } from '../exporting.ts';
import { withCard } from '../../src/domain/keepingCards.ts';
import { makeCardStep, makeCountry, makeKeptCard, makeWeek } from '../cards.ts';
import { makeLogEntry } from '../factories.ts';
import { makeKeptLink, makeLinkLine } from '../links.ts';
import { makeDayAway, makeMilestone, makePlanCost, makePlanPayment, makeViewer } from '../planning.ts';
import { makeOut, makeQuestion } from '../openPayments.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { makeChangeMade, makeOwnTask, makeTold, makeWholeDraft } from '../ownTasks.ts';
import { makeLumenWork, makeWorkStatus } from '../work.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';
import { makeChoice, makeRanked } from '../priorities.ts';

/** The people of the plan of two projects, each with a card changed twice, once in the agreement, a week, a country and leave set. */
function makeCarded(): GanttPlan['people'] {
  const log = [makeCardStep({ agent: 'Agent' }), makeCardStep({ before: { terms: '' } })];
  const countries = [makeCountry(), makeCountry({ country: null })];
  const card = makeKeptCard({ log, countries, weeks: [makeWeek()], leave: { days: 24 } });
  return makeTwoProjectPlan().people.map((one) => withCard(one, card));
}

/** Two tasks kept in Vikha as the plan draws them: one with every field, renamed and moved, and one that says nothing. */
function makeKeptItems(): GanttPlan['items'] {
  const full = makeOwnTask('ACME-1', makeWholeDraft({ parent: 'AC-2', state: 'waiting' }), { formerKeys: ['OLD-1'] });
  const made = makeChangeMade({ comment: 'agreed', agent: 'Claude' });
  const agentsBy = { by: 'pm-1', at: made.at };
  const [was, now] = [full, { ...full, draft: { ...full.draft, title: 'Pay', state: 'done' } }];
  const statuses = [...USUAL_KEPT.statuses, makeWorkStatus({ id: 'waiting', means: 'waiting' })];
  const lists = { ...USUAL_KEPT, ...makeRanked(), statuses };
  const said = { from: null, to: '2026-10-05', ...made };
  const days = [{ field: 'began', ...said } as const, { field: 'closed', ...said } as const];
  const lines = linesOf({ task: was, work: lists }, { task: now, work: lists }, made).map(({ change }) => change);
  const asked = { id: 'c-1', by: 'dev-1', at: made.at, text: 'Ready?' };
  const comments = [asked, { ...asked, id: 'c-2', to: 'c-1', agent: 'Claude' }];
  const byAgent = { ...full.made, agent: 'Claude' };
  const told = makeTold(
    { ...full, agentsBy, estimateAt: '2026-12-02', made: byAgent },
    { history: [...lines, ...days], comments },
  );
  const tasks = [told, makeTold(makeOwnTask('ACME-2'))];
  return sourcedOwn({ tasks, work: lists }).map(({ item }) => ({ ...item, began: '2026-10-05' }));
}

/** A fee paid for a payment, recorded by an agent past a closed month, and the company's rent. */
function makeFullCosts(): NonNullable<GanttPlan['costs']> {
  const log = [makeLogEntry('cost.add' as const, { agent: 'Agent', closed: true })];
  return [
    makePlanCost({ kind: 'fee', payments: ['P-1'], rate: null, rateSource: 'manual', log }),
    makePlanCost({ id: 'C-2', kind: 'overhead', category: 'rent', project: null }),
  ];
}

/** What each project works with, in words of its own. */
const CHOICE = makeChoice({ notes: { high: 'A client waits' } });

/** A link of every shape the plan may send, and a task's lines about two: one that names its task and one closed. */
function makeEveryLink(): Pick<GanttPlan, 'links'> & { readonly told: LinkChange[] } {
  const tracked = { ...makeKeptLink({ id: 'AC-2>AC-9', from: 'AC-2', to: 'AC-9' }), by: null, at: null, tracker: true };
  const line = without(makeLinkLine({ agent: 'Claude', to: 'AC-9' }), ['stood']);
  return {
    links: [
      makeKeptLink({ agent: 'Claude', from: 'AC-1', to: 'AC-2' }),
      { ...tracked, tracker: true },
      { ...tracked, tracker: true, id: null, to: null, closed: true, open: false },
      { ...makeKeptLink({ id: 'link-2', to: 'AC-1' }), from: null, closed: true, open: true },
    ],
    told: [
      { ...line, known: true },
      { ...line, to: null, closed: true, comment: null },
      { ...line, side: 'to', from: 'AC-9', to: null },
    ],
  };
}

/** A payment with two invoices, a receipt on one, and a history of its project and its money. */
function makeFullPayment(): GanttPayment {
  const receipt = { date: '2026-12-02', amount: 400, invoice: 'A-1', rate: 1.1, rateSource: 'nbu' } as const;
  const logged = { ...receipt, currency: 'EUR' };
  return makePlanPayment({
    invoices: [
      { id: 'A-1', number: 'A-1', date: '2026-12-01', amount: 600 },
      { id: '#2', number: null, date: '2026-12-01', amount: 400 },
    ],
    received: [receipt],
    trigger: 'after',
    log: [
      makeMovedFrom('app'),
      {
        ...makeLogEntry('receipt.edit', { agent: 'Agent', closed: true }),
        receipt: { before: logged, after: logged },
      },
    ],
  });
}

/** A plan whose people, tasks, links, payment, costs and time off have every field one may have. */
function makeFullPlan(): GanttPlan {
  const moved = { field: 'due', from: null, to: '2026-12-10', by: 'pm-1', at: '2026-12-01' } as const;
  const asked = { ...makeTimeOffChange('timeOff.ask', { agent: 'Agent' }), at: '2026-12-01T10:00' };
  const fromCalendar = TIME_OFF_LINE_KINDS.map((kind) => ({ ...asked, kind }));
  const { links, told } = makeEveryLink();
  return makeTwoProjectPlan({
    links,
    people: makeCarded(),
    projects: makeTwoProjectPlan().projects.map((one) => ({ ...one, priorities: CHOICE })),
    work: { ...makeLumenWork(), ...makeRanked() },
    timeOff: [
      makeDayAway(),
      makeKeptTimeOff({ log: [asked] }),
      makeKeptTimeOff({ state: 'approved', source: 'calendar', log: fromCalendar }),
    ],
    items: [
      makeMilestone({ loe: true, invoice: true, blockedBy: ['AC-9'], history: [moved, ...told], labels: ['launch'] }),
      makeMilestone({ key: 'AC-2', blockedSince: '2026-12-01', blockedNote: 'Waits for the client' }),
      ...makeKeptItems(),
    ],
    payments: [makeFullPayment()],
    costs: makeFullCosts(),
  });
}

/** The owner's file of this plan. */
function fileOf(plan: GanttPlan): WorkspaceExport {
  const ai = { on: true, provider: 'anthropic', guide: 'Plain words' } as const;
  const { tracker } = makeWorkspaceView();
  const fields = { project: 'customfield_1', start: 'customfield_2' };
  const view = makeWorkspaceView({ ai, tracker: { ...tracker, fields, statuses: { Doing: 'In Progress' } } });
  return exported({ plan, view, madeBy: '1.4.0', madeAt: '2026-12-03T20:15' }, makeViewer(ROLE_TEMPLATES.owner), null);
}

test('AC1: the file read back is the file written, every field of every record in it', () => {
  const file = fileOf(makeFullPlan());
  assert.deepEqual(exportRead(JSON.stringify(file)), file);
});

/** The full plan with a payment nobody agreed the amount of, in question, and one off the chart taken out, each with its history. */
function makeOpenPlan(): GanttPlan {
  const [question, said] = [makeQuestion(), { out: makeOut() }];
  const open = { amount: null, amountWhy: 'client', awaitedSince: '2026-11-20', question } as const;
  const settled = { amount: 5, amountWhy: null, awaitedSince: null, question: null };
  const terms = { project: 'site', title: 'Old', currency: 'EUR', dueByContract: null, termsDays: 0 };
  const log = [
    makeLogEntry('payment.add', { comment: '' }),
    { ...makeLogEntry('payment.edit'), before: { ...terms, ...settled, step: 1 } },
    { ...makeLogEntry('payment.edit', { comment: '' }), before: { question } },
    makeLogEntry('payment.out'),
    { ...makeLogEntry('payment.back', { comment: '' }), before: { ...said, step: 4 } },
  ];
  const off = {
    ...{ id: 'P-9', label: '', title: 'Later' },
    ...{ currency: 'EUR', dueByContract: null, received: [] },
  };
  return {
    ...makeFullPlan(),
    payments: [makePlanPayment({ ...open, log })],
    unplaced: [{ ...off, ...open, ...said, project: 'site', reason: 'noDate', log }],
  };
}

test('#564: a payment with no amount, in question or taken out, and its history, is read back as it was written', () => {
  const file = fileOf(makeOpenPlan());
  const read = exportRead(JSON.stringify(file)).money;
  assert.deepEqual([read?.payments, read?.unplaced], [file.money?.payments, file.money?.unplaced]);
  assert.deepEqual([read?.payments.length, read?.unplaced.length], [1, 1]);
});

test('#427: a line of time off keeps what the calendar did in it, one without it reads back without it, and another kind is refused', () => {
  const file = fileOf(makeFullPlan());
  const read = exportRead(JSON.stringify(file)).plan.timeOff.map(({ log = [] }) => log.map(({ kind }) => kind));
  const calendars = ['wasInCalendar', 'cameFromCalendar', 'movedInCalendar', 'deletedInCalendar'];
  assert.deepEqual(read, [[], [undefined], calendars]);
  const other = JSON.stringify(file).replace('wasInCalendar', 'sentByPigeon');
  assert.throws(() => exportRead(other), /kind/u);
});

test('a file written before a workspace read several projects names its one, read as a list of it', () => {
  const file = fileOf(makeFullPlan());
  const before = JSON.stringify(file).replace('"projects":["ACME"],"project":"ACME"', '"project":"LUM"');
  assert.deepEqual(exportRead(before).settings?.tracker.projects, ['LUM']);
});

test('a file written before a workspace kept its own statuses and types reads back with none', () => {
  const { work, ...plan } = fileOf(makeFullPlan()).plan;
  const file = { ...fileOf(makeFullPlan()), plan };
  assert.deepEqual([work, exportRead(JSON.stringify(file))], [{ ...makeLumenWork(), ...makeRanked() }, file]);
});

test('#808: a file written before a workspace kept its own priorities reads back with its statuses and types alone', () => {
  const { plan, ...file } = fileOf(makeFullPlan());
  const before = { ...file, plan: { ...plan, work: makeLumenWork() } };
  assert.deepEqual(exportRead(JSON.stringify(before)), before);
});

test('#492: a file written before tasks had a priority reads back with none, its list of no labels as it was', () => {
  const plan = makeTwoProjectPlan({ items: makeKeptItems().map((item) => ({ ...item, labels: [] })) });
  const file = fileOf(plan);
  const before = {
    ...file,
    plan: { ...file.plan, items: file.plan.items.map((item) => without(item, ['priority'])) },
  };
  assert.deepEqual(exportRead(JSON.stringify(before)), before);
});

test('AC4: a file written before the plan told the day work began reads back with none', () => {
  const file = fileOf(makeFullPlan());
  const items = file.plan.items.map((item) => without(item, ['began']));
  const read = exportRead(JSON.stringify({ ...file, plan: { ...file.plan, items } }));
  assert.deepEqual(
    read.plan.items,
    file.plan.items.map((item) => ({ ...item, began: null })),
  );
});

test('AC2: a file written before a plan had links reads back with none', () => {
  const { plan, ...file } = fileOf(makeTwoProjectPlan());
  const older = { ...file, plan: without(plan, ['links']) };
  assert.deepEqual(exportRead(JSON.stringify(older)), { ...file, plan: { ...plan, links: [] } });
});

test('AC1: a file with no money and no settings reads back as one', () => {
  const file = { ...fileOf(makeFullPlan()), money: null, settings: null };
  assert.deepEqual(exportRead(JSON.stringify(file)), file);
});

test('AC3: a field nobody named is dropped wherever it was added', () => {
  const file = fileOf(makeFullPlan());
  const planted = JSON.stringify(file).replaceAll(
    /\{(?="(?:id|key|person|name|at|date|number|field|format|asOf|on|finance|reporting|site|tracker)":)/gu,
    '{"planted":"secret-1",',
  );
  assert.equal(planted.split('secret-1').length > 20, true);
  assert.deepEqual(exportRead(planted), file);
});

test('AC3: a file of another format or of a later version is not read', () => {
  const file = fileOf(makeFullPlan());
  assert.throws(() => exportRead(JSON.stringify({ ...file, format: 'plan' })), /vikha-export/u);
  assert.throws(() => exportRead(JSON.stringify({ ...file, version: 2 })), /version/u);
});
