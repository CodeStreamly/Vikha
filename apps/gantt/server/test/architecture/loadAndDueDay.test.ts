// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's load and a payment's expected day in `@vikha/domain` are the design system's, for every plan: the week's
 * planned and logged hours and where they went, its time off and public holidays, norm, share, tone and the decimals
 * its hours are written with, the weeks over capacity, the expected day and its basis, and
 * the load's settings made safe, all as the page computes them, so an agent is told what the page shows.
 *
 * @remarks
 * The rules are run from the vendored bundle's own source (`test/design.ts`), on plans drawn at random: a new design version that changes a
 * rule fails here until the shared domain follows it. The plan has no agents' stories (`GanttDelivery`) and no
 * client's acceptance (`GanttAcceptance`): Vikha's plan holds neither. Where the design system is ahead
 * (`test/designAhead.ts`), a person's weeks are compared but for the hours planned in them and what follows from those.
 */
import assert from 'node:assert/strict';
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
import { z } from 'zod';
import { buildStudioPlan, crossed, day, designed, key, parentIn, someDay, tenths } from '../design.ts';
import { AHEAD, WEEK_AHEAD } from '../designAhead.ts';
import { holidays, person } from '../drawnPeople.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';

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
      listed: fc.record({ holidays }, { requiredKeys: [] }),
    })
    .map(({ today, items, people, away, logs, listed }) => ({
      plan: makeEmptyPlan({
        ...{ today, ...listed },
        items: items.map((drawn, place) =>
          makeMilestone({ ...drawn, key: `K-${String(place)}`, parent: parentIn(items, drawn) }),
        ),
        people: people.map(({ known }, place) => ({ id: `p${String(place)}`, name: 'Dana', short: 'D', ...known })),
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

/**
 * A week of the shared rule with its fields named as the bundle names them.
 *
 * @remarks
 * None of its hours stand on a project closed to who looks (`elsewhere`): the plan compared is whole. Of a person whose
 * weeks the design system does not count otherwise, no work is late, and no absence of the plan has no last day.
 */
function makeDesignWeek(week: WeekLoad): unknown {
  const { planned, logged, norm, offDays, offHours, tone, digits } = week;
  return {
    ...{ planned, logged, norm, offDays, offHours, tone, digits },
    past: week.time === 'past',
    current: week.time === 'current',
    items: week.loggedOn,
    util: week.share,
    over: tone === 'over',
    elsewhere: null,
    ...{ late: [], awayFor: null },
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
    .map(({ monday, ${WEEK_AHEAD.field}: unsaid, ...week }) => week));`;
  return designed(script, { plan: designPlan(plan, load), load });
}

/** The ids of the people whose weeks the design system counts otherwise. */
function peopleAhead(plan: GanttPlan, load: LoadRules): readonly string[] {
  const script = `${AHEAD} return input.people.filter((person) => isLoadAhead(input, person)).map(({ id }) => id);`;
  return z.array(z.string()).parse(designed(script, designPlan(plan, load)));
}

/** What a week says of the hours planned in it: nothing else of it is left out of a comparison. */
const PLANNED = ['planned', 'tone', 'digits', 'util', 'over', 'late'];

/** Everybody's weeks, without the hours planned in those of these people. */
function butPlanned(weeks: unknown, { people }: GanttPlan, ahead: readonly string[]): unknown {
  const all = z.array(z.array(z.record(z.string(), z.unknown()))).parse(weeks);
  return all.map((theirs, at) =>
    ahead.includes(people[at]?.id ?? '')
      ? theirs.map((week) => Object.fromEntries(Object.entries(week).filter(([name]) => !PLANNED.includes(name))))
      : theirs,
  );
}

/** Everybody's weeks by the shared rule and by the design system's, but for where it is ahead. */
function weeksOf(plan: GanttPlan, load: LoadRules): Readonly<Record<'ours' | 'theirs', unknown>> {
  const ahead = peopleAhead(plan, load);
  return {
    ours: butPlanned(ourWeeks(plan, load), plan, ahead),
    theirs: butPlanned(designedWeeks(plan, load), plan, ahead),
  };
}

test.prop([plans, rules], { numRuns: 400 })(
  'every person’s week is the design system’s: hours, where they went, time off, norm, share, tone and decimals',
  (drawn, drawnRules) => {
    const load: LoadRules = { ...drawnRules, hoursMonth: new Map(drawn.hoursMonth) };
    const { ours, theirs } = weeksOf(drawn.plan, load);
    assert.deepEqual(ours, theirs);
  },
);

test('on the demo’s plan every person’s week is the design system’s, by the weekly norm and by hours a month', () => {
  const plan = buildStudioPlan();
  assert.equal(plan.people.length, 6);
  const byMonth = loadRulesOf({ people: Object.fromEntries(plan.people.map(({ id }) => [id, { hours: 120 }])) });
  const read = [weeksOf(plan, loadRulesOf(null)), weeksOf(plan, byMonth)];
  assert.deepEqual(
    read.map(({ ours }) => ours),
    read.map(({ theirs }) => theirs),
  );
});

test.prop([plans, rules])('the weeks over capacity are the design system’s overNorm problems', (drawn, drawnRules) => {
  const load: LoadRules = { ...drawnRules, hoursMonth: new Map(drawn.hoursMonth) };
  const script = `${AHEAD} const ahead = input.plan.people.filter((p) => isLoadAhead(input.plan, p)).map(({ id }) => id);
    return NS.GanttRules.warnings(input.plan, input.load).filter((w) => w.rule === 'overNorm' && !ahead.includes(w.person))
    .map((w) => ({ person: w.person, name: input.plan.people.find((p) => p.id === w.person).name, week: w.args.week, hours: w.args.planned, norm: w.args.norm }));`;
  const expected = designed(script, { plan: designPlan(drawn.plan, load), load });
  const ahead = peopleAhead(drawn.plan, load);
  const ours = overCapacity(drawn.plan, load).filter(({ person: who }) => !ahead.includes(who));
  assert.deepEqual(crossed(ours), expected);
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
      invoices: invoices.map((date) => ({ id: date, number: date, date, amount: 1 })),
    });
    return trigger === undefined ? payment : { ...payment, trigger };
  });

test.prop([plans, payments])('a payment’s expected day and its basis are the design system’s', (drawn, payment) => {
  const plan = { ...drawn.plan, payments: [payment] };
  const script = `${AHEAD} const i = NS.GanttPay.info(input, input.payments[0]);
    return isDayAhead(input, input.payments[0]) ? null : { day: i.expected, basis: i.basis || 'contract' };`;
  const expected = designed(script, designPlan(plan, loadRulesOf(null)));
  fc.pre(expected !== null);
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
