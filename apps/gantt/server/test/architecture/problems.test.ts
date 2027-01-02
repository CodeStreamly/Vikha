// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems `@vikha/domain` finds are the design system's, for every plan: the same number, and each the same rule
 * told of the same thing in the same figures, so the list the server sends is the one the page would draw by itself.
 *
 * @remarks
 * The design system's list is the one GanttApp makes: `GanttDomain.warnings` less what Settings switches off
 * (`GanttView.onlyVisible`), by the plan with the projects' deadlines from Settings on it. It is compared on plans drawn
 * at random, on the demo studio's and on the fixtures', but for where the design system is ahead (`test/designAhead.ts`).
 * The order is not compared, and a problem of no task has no `key` here where the design system writes null.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import {
  addDays,
  PROBLEM_RULES,
  problemSettingsOf,
  problemsOf,
  type GanttCharter,
  type GanttItem,
  type GanttPlan,
  type Settings,
} from '@vikha/domain';
import { buildStudioPlan, crossed, day, designed, key, linksOver, parentIn, someDay, tenths } from '../design.ts';
import { besideDesigned, CHECKS_AHEAD } from '../designAhead.ts';
import { person } from '../drawnPeople.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import { sources } from '../support.ts';

/** The problems the shared domain finds in this plan under these settings, beside those the design system finds. */
function foundIn(plan: GanttPlan, settings: Settings): ReturnType<typeof besideDesigned> {
  return besideDesigned(plan, settings, problemsOf(plan, problemSettingsOf(settings)));
}

/** What of an item the rules read, drawn at random; the tracker marks only a milestone as one without end. */
function makeDrawnItems() {
  return fc.record({
    type: fc.constantFrom<GanttItem['type']>('epic', 'epic', 'story', 'task', 'bug', 'subtask', 'subtask'),
    title: fc.constantFrom('Launch', ' launch', 'Checkout', 'Weekly — Meetings'),
    project: fc.constantFrom('site', 'app', null),
    parent: fc.option(key, { nil: null }),
    epic: fc.option(key, { nil: null }),
    dates: fc.record({ start: someDay, due: someDay, closed: someDay }),
    created: day,
    cat: fc.constantFrom<GanttItem['cat']>('todo', 'progress', 'done'),
    status: fc.constantFrom<GanttItem['status']>('To Do', 'In Progress', 'Blocked', 'Done', 'Canceled'),
    assignee: fc.option(fc.constantFrom('p0', 'p1'), { nil: null }),
    estimate: fc.option(fc.oneof(tenths(80), fc.constantFrom(8, 40)), { nil: null }),
    invoice: fc.constantFrom(false, false, false, true),
    isEndless: fc.constantFrom(false, false, true),
    blockedSince: fc.option(day, { nil: undefined }),
    blockedNote: fc.constantFrom(null, null, '', 'The bank'),
  });
}

/** An item's milestone as the server places it: a milestone of the plan, and none for a milestone itself. */
function milestoneIn(items: readonly { type: string }[], drawn: { type: string; epic: string | null }): string | null {
  if (drawn.type === 'epic' || drawn.epic === null) return null;
  return items[Number(drawn.epic.slice(2))]?.type === 'epic' ? drawn.epic : null;
}

/** What a payment is drawn from: an item or none, a task that invoices it or none, and its money. */
function makeDrawnTerms() {
  return fc.record({
    epic: fc.option(key, { nil: null }),
    task: fc.option(key, { nil: null }),
    project: fc.constantFrom('site', 'app'),
    currency: fc.constantFrom('EUR', 'USD'),
    dueByContract: day,
    trigger: fc.constantFrom<('before' | 'after')[]>('before', 'after'),
    invoiced: fc.option(day, { nil: null }),
    saidOn: fc.option(day, { nil: null }),
    received: fc.array(
      fc.record({ date: day, amount: fc.constantFrom(400, 550, 950), rate: fc.constantFrom(null, 1.1) }),
      {
        maxLength: 2,
      },
    ),
  });
}

/** Three payments at most, the money of each received, said not to have come or neither. */
function makeDrawnPayments() {
  return fc.array(makeDrawnTerms(), { maxLength: 3 }).map((all) =>
    all.map(({ invoiced, saidOn, ...drawn }, place) =>
      makePlanPayment({
        ...drawn,
        id: `P-${String(place)}`,
        invoices: invoiced === null ? [] : [{ id: '7', number: '7', date: invoiced, amount: 1000 }],
        ...(saidOn === null ? {} : { notCome: { date: saidOn, by: 'p0' } }),
      }),
    ),
  );
}

/** The projects' charters, one at most for each, at any of their stages; undefined on a plan that keeps none. */
function makeDrawnCharters() {
  const charter = fc.record({
    project: fc.constantFrom('site', 'app'),
    state: fc.constantFrom<GanttCharter['state']>('draft', 'approved', 'closing', 'closed'),
  });
  return fc.option(fc.uniqueArray(charter, { selector: ({ project }) => project }), { nil: undefined });
}

/** What people said of the items: a milestone lives without a date, a task is the team's, each at any of them. */
function makeDrawnMarks() {
  const said = fc.record({ noDate: fc.boolean(), shared: fc.boolean() }, { requiredKeys: [] });
  return fc.option(fc.dictionary(key, said, { maxKeys: 4 }), { nil: undefined });
}

/** Hours somebody logged on one of the items. */
function makeDrawnLogs() {
  return fc.record({ person: fc.constantFrom('p0', 'p1', 'p2'), date: day, hours: tenths(30), key });
}

/** The parts of a plan that may be left out of it. */
interface SaidParts {
  readonly charters: GanttPlan['charters'] | undefined;
  readonly marks: GanttPlan['marks'] | undefined;
}

/** What was drawn of the charters and the marks, each left out of the plan when none was. */
function saidOf({ charters, marks }: SaidParts) {
  return { ...(charters === undefined ? {} : { charters }), ...(marks === undefined ? {} : { marks }) };
}

/** A plan of two projects drawn at random, on a day drawn too. */
function makeDrawnPlans() {
  return fc
    .record({
      today: day,
      taskUrlBase: fc.constantFrom('', 'https://tracker.example/browse/'),
      items: fc.array(makeDrawnItems(), { maxLength: 9 }),
      away: fc.array(fc.tuple(fc.constantFrom('p0', 'p1'), day, fc.constantFrom(null, 3)), { maxLength: 4 }),
      staff: fc.tuple(person, person),
      logs: fc.array(makeDrawnLogs(), { maxLength: 8 }),
      links: linksOver(['K-0', 'K-1', 'K-2', 'K-3', 'ZZ-1'], 8),
      payments: makeDrawnPayments(),
      charters: makeDrawnCharters(),
      marks: makeDrawnMarks(),
    })
    .map(({ today, taskUrlBase, items, away, staff, logs, links, payments, charters, marks }) =>
      makeEmptyPlan({
        ...{ today, taskUrlBase, links, ...saidOf({ charters, marks }) },
        projects: ['site', 'app'].map((id) => ({ id, name: `The ${id}`, priority: 1, team: [] })),
        people: [...staff.map(({ known }) => known), { norm: 40 }].map((known, place) => {
          const id = `p${String(place)}`;
          return { ...known, id, name: id, short: id };
        }),
        timeOff: away.map(([who, from, hours]) => ({ person: who, from, to: from, note: '', hours })),
        items: items.map(({ dates, blockedSince, isEndless, ...drawn }, place) =>
          makeMilestone({
            ...drawn,
            ...dates,
            ...(blockedSince === undefined ? {} : { blockedSince }),
            key: `K-${String(place)}`,
            parent: parentIn(items, drawn),
            epic: milestoneIn(items, drawn),
            loe: drawn.type === 'epic' && isEndless,
          }),
        ),
        worklogs: logs,
        finance: { reporting: 'USD', rates: {}, paidShare: 0.95 },
        payments,
      }),
    );
}

/** How Settings runs a project, and what it may hold that says nothing. */
function makeDrawnDeadline() {
  return fc.constantFrom('dated', 'ongoing', 'never');
}

/** The shared settings the problems are found by, drawn at random, and what they may hold out of bounds. */
function makeDrawnSettings() {
  return fc.record({
    blockedLimit: fc.constantFrom(0, 1, 3, 25, 'many'),
    soonDays: fc.constantFrom(0, 1, 14, 29.5, 60, 75, 'soon'),
    loadOver: fc.constantFrom(100, 120),
    horizonWeeks: fc.constantFrom(1, 6),
    hiddenProjects: fc.subarray(['site', 'app']),
    emptyProjects: fc.constantFrom('show', 'hide'),
    hiddenPeople: fc.subarray(['p0', 'p1']),
    deadlines: fc.record({ site: makeDrawnDeadline(), app: makeDrawnDeadline() }),
  });
}

test.prop([makeDrawnPlans(), makeDrawnSettings()], { numRuns: 1500 })(
  'AC3: every problem of a plan is the design system’s, and there are as many',
  (plan, kept) => {
    const { ours, designed: theirs } = foundIn(plan, kept);
    assert.deepEqual(ours, theirs);
  },
);

/** Work under a milestone some days from today, about as near as Settings calls near, and what Settings calls so. */
function makeDrawnNearing() {
  const ahead = [-1, 0, 1, 2, 13, 14, 15, 59, 60, 61] as const;
  return fc
    .record({
      ahead: fc.constantFrom(...ahead),
      soonDays: fc.constantFrom<(number | string)[]>(...ahead, 'soon'),
      type: fc.constantFrom<GanttItem['type'][]>('task', 'subtask'),
      cat: fc.constantFrom<GanttItem['cat'][]>('todo', 'progress'),
      assignee: fc.constantFrom(null, null, 'p0'),
    })
    .map(({ ahead: days, soonDays, ...drawn }) => {
      const today = '2026-12-03';
      const milestone = makeMilestone({ key: 'K-0', due: addDays(today, days) });
      const work = makeMilestone({ key: 'K-1', epic: 'K-0', start: null, due: null, ...drawn });
      return { plan: makeEmptyPlan({ today, items: [milestone, work] }), kept: { soonDays } };
    });
}

test.prop([makeDrawnNearing()], { numRuns: 1000 })(
  'work of a milestone about as near as Settings calls near is told as nobody’s and as overdue from the page’s own day',
  ({ plan, kept }) => {
    const { ours, designed: theirs } = foundIn(plan, kept);
    assert.deepEqual(ours, theirs);
  },
);

test('AC3: on the demo’s plan the server finds as many problems as the page, and the same ones', () => {
  const plan = buildStudioPlan();
  const { ours, designed: theirs } = foundIn(plan, {});
  assert.deepEqual(ours, theirs);
  assert.equal(problemsOf(plan, problemSettingsOf({})).length, 23);
});

test('AC3: on the fixtures’ plan the server finds as many problems as the page, and the same ones', () => {
  const plan = buildPlan(sources());
  const { ours, designed: theirs } = foundIn(plan, {});
  assert.deepEqual(ours, theirs);
  assert.equal(problemsOf(plan, problemSettingsOf({})).length, 1);
});

test('AC2: GanttApp lists exactly the problems sent with the plan, whatever it finds by itself, a check for each rule', () => {
  const plan = buildStudioPlan();
  const [first, second] = problemsOf(plan, problemSettingsOf({}));
  const script = `const byKey = Object.fromEntries(input.plan.items.map((i) => [i.key, i]));
    const checks = Object.fromEntries(input.rules.map((r) => [r, (data) => data.problems.filter((p) => p.rule === r)]));
    return input.sent.map((problems) =>
      NS.GanttDomain.warnings(NS.GanttDomain.carry(Object.assign({}, input.plan, { byKey, problems }), { checks }), {}));`;
  const rules = [...PROBLEM_RULES, ...CHECKS_AHEAD.map(({ rule }) => rule)];
  const listed = designed(script, { plan, rules, sent: [[], [first, second]] });
  assert.deepEqual(listed, crossed([[], [first, second]]));
});
