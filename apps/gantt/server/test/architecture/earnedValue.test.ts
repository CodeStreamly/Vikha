// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Earned value, the critical path and what is overdue in `@vikha/domain` are the design system's, for every plan, so
 * the page shows what it showed when it worked them out by itself, and the figures of a milestone's card are those its
 * problem tells an agent.
 *
 * @remarks
 * The design system's rules run from the vendored bundle's own source (`test/design.ts`), on plans drawn at random and
 * on the demo studio's: a new design version that changes one fails here until the shared domain follows it. Its
 * figures are read under the shared domain's names; its `basis` and `apart` tell of projects run without estimates,
 * which no plan of ours holds.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import {
  criticalPathOf,
  earnedFiguresOf,
  isOverdue,
  itemByKey,
  problemSettingsOf,
  problemsOf,
  type GanttItem,
  type GanttPlan,
  type ValueScope,
} from '@vikha/domain';
import { buildStudioPlan, crossed, day, designed, linksOver, parentIn, someDay, tenths } from '../design.ts';
import { makeMoved } from '../ownTasks.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';

/** The keys the drawn work goes under or is linked by: two milestones, then work. */
const KEYS = Array.from({ length: 9 }, (_, place) => `K-${String(place)}`);

/** One of the drawn milestones. */
const milestone = fc.constantFrom('K-0', 'K-1');

/** What tells that work was under way on 20 Nov 2026 and then stopped: the day it began, and the move out of work. */
const STOPPED: Partial<GanttItem> = {
  began: '2026-11-20',
  history: [makeMoved('progress', 'blocked', '2026-11-20T09:00')],
};

/** What of an item the rules read, drawn at random. */
function makeDrawnItem(types: readonly GanttItem['type'][]) {
  return fc.record({
    type: fc.constantFrom(...types),
    project: fc.constantFrom('site', 'app', null),
    parent: fc.option(fc.constantFrom(...KEYS), { nil: null }),
    epic: fc.option(milestone, { nil: null, freq: 5 }),
    start: someDay,
    due: someDay,
    closed: someDay,
    cat: fc.constantFrom<GanttItem['cat'][]>('todo', 'progress', 'done'),
    status: fc.constantFrom<GanttItem['status'][]>('To Do', 'In Progress', 'Blocked', 'Done', 'Canceled'),
    estimate: fc.option(fc.oneof(tenths(80), fc.constantFrom(0, 8, 40)), { nil: null }),
    done: fc.constantFrom<Partial<GanttItem>[]>({}, STOPPED),
    invoice: fc.constantFrom(false, false, false, true),
    loe: fc.constantFrom(false, false, false, true),
  });
}

/** A plan of two milestones and up to seven pieces of work under them, with hours logged, on a day drawn too. */
const plans = fc
  .record({
    today: day,
    milestones: fc.tuple(makeDrawnItem(['epic']), makeDrawnItem(['epic'])),
    work: fc.array(makeDrawnItem(['story', 'task', 'bug', 'subtask', 'subtask']), { maxLength: 7 }),
    logs: fc.array(fc.tuple(day, tenths(30), fc.constantFrom(...KEYS)), { maxLength: 8 }),
    ...{ links: linksOver(KEYS, 14) },
  })
  .map(({ today, milestones, work, logs, links }) => {
    const drawn = [...milestones.map((one) => ({ ...one, epic: null, parent: null })), ...work];
    return makeEmptyPlan({
      ...{ today, links },
      projects: ['site', 'app'].map((id) => ({ id, name: `The ${id}`, priority: 1, team: [] })),
      items: drawn.map(({ done, ...item }, place) =>
        makeMilestone({ ...item, ...done, key: `K-${String(place)}`, parent: parentIn(drawn, item) }),
      ),
      worklogs: logs.map(([date, hours, key]) => ({ person: 'p0', date, hours, key })),
    });
  });

/** The projects Settings runs without end, drawn at random. */
const endless = fc.subarray(['site', 'app']);

/** The plan as the bundle reads it: each item by its key, and how Settings runs each project on it. */
const DESIGN_PLAN = `const plan = Object.assign({}, input.plan, {
  byKey: Object.fromEntries(input.plan.items.map((i) => [i.key, i])),
  projects: input.plan.projects.map((p) => Object.assign({}, p, input.endless.includes(p.id) ? { deadlines: 'ongoing' } : {})),
});`;

/** Every scope of a plan, in the shared domain's words. */
function scopesOf({ projects, items }: GanttPlan): ValueScope[] {
  const ids = projects.map(({ id }) => id);
  return [
    { all: true },
    { projects: ids },
    ...ids.map((id) => ({ projects: [id] })),
    ...items.map(({ key, type }) => (type === 'epic' ? { milestone: key } : { task: key })),
  ];
}

/** The figures of every scope by the shared domain. */
function ourFigures(plan: GanttPlan, ongoing: readonly string[]): unknown {
  return crossed(scopesOf(plan).map(earnedFiguresOf(plan, new Set(ongoing))));
}

/** The figures of every scope by the bundle's own rule, under the shared domain's names. */
function designedFigures(plan: GanttPlan, ongoing: readonly string[]): unknown {
  const script = `${DESIGN_PLAN}
    const asked = (s) => s.projects ? { project: s.projects } : s.milestone ? { epic: s.milestone } : s.task ? { key: s.task } : s;
    const named = ({ bac: budget, pv: planned, ev: earned, ac: actual, sv: ahead, cv: saved, spi, cpi, eac: forecast,
      etc: toSpend, vac: spare, pct: donePercent, ongoing: isOngoing, milestones, curve }) => ({ budget, planned, earned,
      actual, ahead, saved, spi, cpi, forecast, toSpend, spare, donePercent, isOngoing,
      milestones: milestones.map(({ key, title, x: due, late: isLate }) => ({ key, title, due, isLate })),
      curve: curve.map(({ monday, pv: planned, ev: earned, ac: actual, spi, cpi }) =>
        ({ monday, planned, earned, actual, spi, cpi })) });
    return input.scopes.map((s) => NS.GanttRules.evm(plan, asked(s))).map((v) => v && named(v));`;
  return designed(script, { plan, endless: ongoing, scopes: scopesOf(plan) });
}

test.prop([plans, endless], { numRuns: 1000 })(
  'AC1, AC2: the earned value of every scope is the design system’s, projects run without end among them',
  (plan, ongoing) => {
    assert.deepEqual(ourFigures(plan, ongoing), designedFigures(plan, ongoing));
  },
);

test('AC1: on the demo’s plan the earned value of every scope is the design system’s', () => {
  const plan = buildStudioPlan();
  assert.deepEqual(ourFigures(plan, []), designedFigures(plan, []));
});

/** Each milestone's critical path and the overdue tasks, by the shared domain. */
function ourMarks(plan: GanttPlan): unknown {
  const { items, today } = plan;
  const milestones = items.filter(({ type }) => type === 'epic');
  const itemOf = itemByKey(items);
  const late = items.filter((item) => isOverdue(item, today, itemOf));
  return [milestones.map(({ key }) => [...criticalPathOf(plan, key)]), late.map(({ key }) => key)];
}

/** The same by the bundle's own rules. */
function designedMarks(plan: GanttPlan): unknown {
  const script = `${DESIGN_PLAN} const R = NS.GanttRules;
    return [plan.items.filter((i) => i.type === 'epic').map((e) => [...R.criticalPath(plan, e.key)]),
      plan.items.filter((i) => R.isOverdue(plan, i)).map((i) => i.key)];`;
  return designed(script, { plan, endless: [] });
}

test.prop([plans], { numRuns: 1000 })(
  'AC4, AC5: every critical path, back from its end, and every overdue task are the design system’s',
  (plan) => {
    assert.deepEqual(ourMarks(plan), designedMarks(plan));
  },
);

test('AC4, AC5: on the demo’s plan the critical paths and the overdue tasks are the design system’s', () => {
  const plan = buildStudioPlan();
  assert.deepEqual(ourMarks(plan), designedMarks(plan));
});

test('AC3: a milestone’s problem tells the figures of its card, on the demo’s plan', () => {
  const plan = buildStudioPlan();
  const low = problemsOf(plan, problemSettingsOf({})).filter(({ rule }) => rule === 'lowEvm');
  const figuresIn = earnedFiguresOf(plan, new Set());
  const cards = low.map(({ key = '' }) => figuresIn({ milestone: key }));
  assert.equal(low.length, 2);
  assert.deepEqual(
    low.map(({ args: { pv, ev, ac, spi, cpi } }) => [pv, ev, ac, spi, cpi]),
    cards.map((card) => [card?.planned, card?.earned, card?.actual, card?.spi, card?.cpi]),
  );
});
