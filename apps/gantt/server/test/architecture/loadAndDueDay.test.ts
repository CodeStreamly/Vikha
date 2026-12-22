// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's load and a payment's expected day in `@vikha/domain` are the design system's, for every plan: the week's
 * planned and logged hours and where they went, its time off, norm, share and tone, the weeks over capacity, the expected day and its basis, and
 * the load's settings made safe, all as the page computes them, so an agent is told what the page shows.
 *
 * @remarks
 * The rules are run from the vendored bundle's own source (`GanttDates`, `GanttIndex`, `GanttRules`, `GanttMoney`,
 * `GanttPay`, `GanttSettings`, and `GanttDomain`, through which the rules read one another) in an empty context, on plans drawn at random: a new design version that changes a
 * rule fails here until the shared domain follows it. The plan has no agents' stories (`GanttDelivery`) and no
 * client's acceptance (`GanttAcceptance`): Vikha's plan holds neither, so the bundle runs without them too.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { fc, test } from '@fast-check/vitest';
import {
  addDays,
  expectedDue,
  loadOf,
  loadRulesOf,
  overCapacity,
  type GanttPayment,
  type GanttPlan,
  type LoadRules,
  type SettingValue,
  type Settings,
  type WeekLoad,
} from '@vikha/domain';
import { buildPlan } from '../../src/domain/plan.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { workOn } from '../../src/infrastructure/demo/work.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';
import { REPOSITORY, sources } from '../support.ts';

/** The design system's bundle, as vendored. */
const BUNDLE = readFileSync(new URL('apps/gantt/design-system/bundle.js', REPOSITORY), 'utf8');

/** The bundle's source from where `start` opens to the end of `end`. */
function section(start: string, end: string): string {
  const from = BUNDLE.indexOf(start);
  return BUNDLE.slice(from, BUNDLE.indexOf(end, from) + end.length);
}

/** An empty context holding the bundle's rules under `NS`, as the page's bundle holds them. */
const DESIGN = createContext({ NS: {}, given: '' });
runInContext(
  [
    section('function dayNum(iso)', 'NS.GanttDates = GanttDates;'),
    section('const GanttIndex = (function', 'NS.GanttIndex = GanttIndex;'),
    section('const GanttRules = (function', 'NS.GanttRules = GanttRules;'),
    section('const GanttMoney = (function', 'NS.GanttMoney = GanttMoney;'),
    section('const GanttPay = (function', 'NS.GanttPay = GanttPay;'),
    section('const GanttSettings = (function', 'NS.GanttSettings = GanttSettings;'),
    section('const GanttDomain = (function', 'NS.GanttDomain = GanttDomain;'),
  ].join('\n'),
  DESIGN,
);

/** What the bundle's rules answer to this script, which reads its input as `input` and returns a value. */
function designed(script: string, input: unknown): unknown {
  DESIGN['given'] = JSON.stringify(input);
  const answer: unknown = JSON.parse(
    String(runInContext(`JSON.stringify((function (input) { ${script} })(JSON.parse(given)))`, DESIGN)),
  );
  return answer;
}

/** A value as it crosses JSON, to compare with what the bundle answers. */
function crossed(value: unknown): unknown {
  const text = JSON.stringify(value, (_key, part: unknown): unknown =>
    part instanceof Map ? Object.fromEntries(new Map<string, unknown>(part)) : part,
  );
  const parsed: unknown = JSON.parse(text);
  return parsed;
}

/** A day from 9 Nov 2026 to 17 Jan 2027, and one that may be missing. */
const day = fc.nat({ max: 69 }).map((count) => addDays('2026-11-09', count));
const someDay = fc.option(day, { nil: null });

/** The key of one of the first six items. */
const key = fc.nat({ max: 5 }).map((place) => `K-${String(place)}`);

/** Hours to a tenth, up to this many. */
const tenths = (most: number): fc.Arbitrary<number> => fc.nat({ max: most * 10 }).map((count) => count / 10);

/** Items of a plan drawn at random: any kind, under any parent or milestone, with or without days, estimate and assignee. */
function makeDrawnItems() {
  return fc.record({
    type: fc.constantFrom('epic', 'story', 'task', 'bug', 'subtask'),
    parent: fc.option(key, { nil: null }),
    epic: fc.option(key, { nil: null }),
    start: someDay,
    due: someDay,
    closed: someDay,
    cat: fc.constantFrom('todo', 'progress', 'done'),
    status: fc.constantFrom('To Do', 'In Progress', 'Blocked', 'Canceled'),
    assignee: fc.option(fc.constantFrom('p0', 'p1', 'p2'), { nil: null }),
    estimate: fc.option(fc.oneof(tenths(80), fc.constantFrom(8, 16, 40, 48)), { nil: null }),
    spent: fc.option(tenths(40), { nil: null }),
    invoice: fc.boolean(),
    loe: fc.boolean(),
  });
}

/** An item drawn at random. */
const item = makeDrawnItems();

/** An item's parent when it can be one: a tracker hangs nothing under a sub-task. */
function parentIn(items: readonly { type: string }[], drawn: { parent: string | null }): string | null {
  const parent = drawn.parent === null ? undefined : items[Number(drawn.parent.slice(2))];
  return parent === undefined || parent.type === 'subtask' ? null : drawn.parent;
}

/** A person: a weekly norm, and hours a month when Settings sets them. */
const person = fc.record({
  norm: fc.constantFrom(0, 32, 36.6, 40),
  hoursMonth: fc.option(fc.integer({ min: 0, max: 300 }), { nil: undefined }),
});

/** A plan of up to three people, their time off and logged hours, on a day drawn too. */
function makeDrawnPlans() {
  return fc
    .record({
      today: day,
      items: fc.array(item, { maxLength: 10 }),
      people: fc.array(person, { minLength: 1, maxLength: 3 }),
      away: fc.array(
        fc.tuple(fc.nat({ max: 2 }), day, fc.nat({ max: 4 }), fc.option(fc.integer({ min: -1, max: 10 }))),
        {
          maxLength: 4,
        },
      ),
      logs: fc.array(fc.tuple(fc.nat({ max: 2 }), day, tenths(9)), { maxLength: 8 }),
    })
    .map(({ today, items, people, away, logs }) => ({
      plan: makeEmptyPlan({
        today,
        items: items.map((drawn, place) =>
          makeMilestone({ ...drawn, key: `K-${String(place)}`, parent: parentIn(items, drawn) }),
        ),
        people: people.map(({ norm }, place) => ({ id: `p${String(place)}`, name: 'Dana', short: 'D', norm })),
        timeOff: away.map(([who, from, length, hours]) => {
          return { person: `p${String(who)}`, from, to: addDays(from, length), note: '', hours };
        }),
        worklogs: logs.map(([who, date, hours]) => ({ person: `p${String(who)}`, date, hours, key: 'K-0' })),
      }),
      hoursMonth: people.flatMap(({ hoursMonth }, place) =>
        hoursMonth === undefined ? [] : [[`p${String(place)}`, hoursMonth] as const],
      ),
    }));
}

/** Plans drawn at random. */
const plans = makeDrawnPlans();

/** The load's rules, drawn within their bounds, with these hours a month. */
const rules = fc.record({
  loadUnder: fc.oneof(fc.constantFrom(20, 40, 50), fc.integer({ min: 0, max: 95 })),
  loadOver: fc.oneof(fc.constantFrom(100, 120), fc.integer({ min: 100, max: 200 })),
  horizonWeeks: fc.integer({ min: 1, max: 26 }),
  hiddenPeople: fc.subarray(['p0', 'p1', 'p2']),
});

/** The plan as the bundle reads it: each item by key, the hours a month on their people, those switched off. */
function designPlan(plan: GanttPlan, load: LoadRules): unknown {
  const people = plan.people.map((one) => ({ ...one, hoursMonth: load.hoursMonth.get(one.id) }));
  return {
    ...plan,
    people,
    byKey: Object.fromEntries(plan.items.map((one) => [one.key, one])),
    hiddenPeople: load.hiddenPeople,
  };
}

/** The Mondays from three weeks before the plan's day to six weeks after it. */
const WEEKS = `const D = NS.GanttDates, mon = D.mondayOf(D.dayNum(input.plan.today));
  const mondays = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((week) => mon + 7 * week);`;

/** The Mondays the bundle checks weeks on for this plan, as ISO days. */
function designedMondays(plan: GanttPlan): string[] {
  const listed = designed(`${WEEKS} return mondays.map(D.isoOf);`, { plan });
  const days: unknown[] = Array.isArray(listed) ? listed : [];
  return days.filter((monday) => typeof monday === 'string');
}

/** A week of the shared rule with its fields named as the bundle names them. */
function makeDesignWeek(week: WeekLoad): unknown {
  const { planned, logged, norm, offDays, offHours, tone } = week;
  return {
    ...{ planned, logged, norm, offDays, offHours, tone },
    past: week.time === 'past',
    current: week.time === 'current',
    items: week.loggedOn,
    util: week.share,
    over: tone === 'over',
  };
}

/** Every person's weeks around the plan's day by the shared rule, as the bundle names a week's fields. */
function ourWeeks(plan: GanttPlan, load: LoadRules): unknown {
  const read = loadOf(plan, load);
  const mondays = designedMondays(plan);
  return crossed(plan.people.map((one) => mondays.map(read(one)).map(makeDesignWeek)));
}

/** Every person's weeks around the plan's day by the bundle's own rule. */
function designedWeeks(plan: GanttPlan, load: LoadRules): unknown {
  const script = `${WEEKS} return input.plan.people.map((p) => NS.GanttRules.weeklyLoad(input.plan, p.id, mondays, input.load)
    .map(({ monday, ...week }) => week));`;
  return designed(script, { plan: designPlan(plan, load), load });
}

test.prop([plans, rules], { numRuns: 400 })(
  'every person’s week is the design system’s: hours, where they went, time off, norm, share and tone',
  (drawn, drawnRules) => {
    const load: LoadRules = { ...drawnRules, hoursMonth: new Map(drawn.hoursMonth) };
    assert.deepEqual(ourWeeks(drawn.plan, load), designedWeeks(drawn.plan, load));
  },
);

/** The demo studio's plan on Friday 18 Dec 2026, as the server builds it from its invented tracker and team. */
function buildStudioPlan(): GanttPlan {
  const today = '2026-12-18';
  return buildPlan(sources({ tasks: workOn(today), team: teamFrom(STUDIO.team(today)), timeOff: [], today }));
}

test('on the demo’s plan every person’s week is the design system’s, by the weekly norm and by hours a month', () => {
  const plan = buildStudioPlan();
  assert.equal(plan.people.length, 6);
  const byMonth = loadRulesOf({ people: Object.fromEntries(plan.people.map(({ id }) => [id, { hours: 120 }])) });
  assert.deepEqual(
    [ourWeeks(plan, loadRulesOf(null)), ourWeeks(plan, byMonth)],
    [designedWeeks(plan, loadRulesOf(null)), designedWeeks(plan, byMonth)],
  );
});

test.prop([plans, rules])('the weeks over capacity are the design system’s overNorm problems', (drawn, drawnRules) => {
  const load: LoadRules = { ...drawnRules, hoursMonth: new Map(drawn.hoursMonth) };
  const script = `return NS.GanttRules.warnings(input.plan, input.load).filter((w) => w.rule === 'overNorm')
    .map((w) => ({ person: w.person, name: input.plan.people.find((p) => p.id === w.person).name, week: w.args.week, hours: w.args.planned, norm: w.args.norm }));`;
  const expected = designed(script, { plan: designPlan(drawn.plan, load), load });
  assert.deepEqual(crossed(overCapacity(drawn.plan, load)), expected);
});

/** A payment of one of the plan's items or of none, a prepayment or not, with its terms and invoices. */
const payments = fc
  .record({
    epic: fc.option(key, { nil: null }),
    trigger: fc.constantFrom(undefined, 'before', 'after'),
    termsDays: fc.nat({ max: 30 }),
    invoices: fc.array(day, { maxLength: 3 }),
  })
  .map(({ epic, trigger, termsDays, invoices }): GanttPayment => {
    const payment = makePlanPayment({
      epic,
      termsDays,
      invoices: invoices.map((date) => ({ number: date, date, amount: 1 })),
    });
    return trigger === undefined ? payment : { ...payment, trigger };
  });

test.prop([plans, payments])('a payment’s expected day and its basis are the design system’s', (drawn, payment) => {
  const plan = { ...drawn.plan, payments: [payment] };
  const script =
    'const i = NS.GanttPay.info(input, input.payments[0]); return { day: i.expected, basis: i.basis || "contract" };';
  const expected = designed(script, designPlan(plan, loadRulesOf(null)));
  assert.deepEqual(crossed(expectedDue(plan.items, payment)), expected);
});

/** A setting as the page may have kept it: a number, a word, nothing, a list or an object. */
const kept: fc.Arbitrary<SettingValue> = fc.oneof(
  fc.double({ min: -50, max: 400, noNaN: true }),
  fc.constantFrom('7', 'many', '', null, true),
  fc.nat({ max: 400 }).map((hours) => [hours]),
);

/** The shared settings with these load values, and a list of people switched off holding a number among the ids. */
function makeKeptSettings(load: Settings): Settings {
  return { ...load, hiddenPeople: ['p0', 3] };
}

test.prop([kept, kept, kept, fc.dictionary(fc.constantFrom('p0', 'p1', 'ann'), fc.record({ hours: kept }))])(
  'the load’s settings are read as the design system makes them safe',
  (loadUnder, loadOver, horizonWeeks, people) => {
    const settings = makeKeptSettings({ loadUnder, loadOver, horizonWeeks, people });
    const script = `const s = NS.GanttSettings.clamp(input); return { loadUnder: s.loadUnder, loadOver: s.loadOver,
      horizonWeeks: s.horizonWeeks, hoursMonth: Object.fromEntries(Object.entries(s.people).map(([id, p]) => [id, p.hours])),
      hiddenPeople: s.hiddenPeople };`;
    assert.deepEqual(crossed(loadRulesOf(settings)), designed(script, settings));
  },
);
