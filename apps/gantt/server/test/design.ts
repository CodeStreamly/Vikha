// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's own rules, run from the vendored bundle's source in an empty context, and what plans drawn at
 * random are made of: for the tests that hold the shared domain to what the page shows.
 *
 * @remarks
 * Only the bundle's modules named here run: a plan of Vikha holds none of what its others read (agents' stories,
 * acceptance, risks, budgets), so the bundle's rules run without them too.
 */
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { fc } from '@fast-check/vitest';
import { addDays, type GanttPlan, type Settings } from '@vikha/domain';
import { buildPlan } from '../src/domain/plan.ts';
import { teamFrom } from '../src/domain/team.ts';
import { STUDIO } from '../src/infrastructure/demo/content.ts';
import { workOn } from '../src/infrastructure/demo/work.ts';
import { REPOSITORY, sources } from './support.ts';

/** The design system's bundle, as vendored. */
const BUNDLE = readFileSync(new URL('apps/gantt/design-system/bundle.js', REPOSITORY), 'utf8');

/**
 * The bundle's source from where `start` opens to the end of `end`.
 *
 * @throws an Error when the bundle has neither any more, so a rule never drops out of the comparison unseen.
 */
function section(start: string, end: string): string {
  const from = BUNDLE.indexOf(start);
  const to = BUNDLE.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`The design system's bundle no longer holds «${start}» to «${end}»`);
  return BUNDLE.slice(from, to + end.length);
}

/** An empty context holding the bundle's rules under `NS`, as the page's bundle holds them. */
const DESIGN = createContext({ NS: {}, given: '' });
runInContext(
  [
    section('function dayNum(iso)', 'NS.GanttDates = GanttDates;'),
    section('const GanttIndex = (function', 'NS.GanttIndex = GanttIndex;'),
    section('const GanttRecords = (() => {', 'Object.assign(NS, { GanttRecords });'),
    section('const GanttPlans = (function', 'Object.assign(NS, { GanttPlans });'),
    section('const GanttKinds = (function', 'Object.assign(NS, { GanttKinds });'),
    section('const GanttRules = (function', 'NS.GanttRules = GanttRules;'),
    section('const GanttUnknown = (function', 'Object.assign(NS.GanttRules, GanttUnknown);'),
    section('const GanttRoles = (function', 'Object.assign(NS, { GanttRoles });'),
    section('const GanttClient = (function', 'Object.assign(NS, { GanttClient });'),
    section('const GanttReach = (function', 'Object.assign(NS, { GanttReach });'),
    section('const GanttTeam = (function', 'Object.assign(NS, { GanttTeam });'),
    section('const GanttAccess = (function', 'Object.assign(NS, { GanttAccess });'),
    section('const GanttTimeOff = (function', 'Object.assign(NS, { GanttTimeOff });'),
    section('const GanttWeek = (function', 'Object.assign(NS, { GanttWeek });'),
    section('const GanttHolidays = (function', 'Object.assign(NS, { GanttHolidays });'),
    section('const GanttLeave = (function', 'Object.assign(NS, { GanttLeave });'),
    section('const GanttStages = (function', 'Object.assign(NS, { GanttStages });'),
    section('const GanttMoney = (function', 'NS.GanttMoney = GanttMoney;'),
    section('const GanttPay = (function', 'NS.GanttPay = GanttPay;'),
    section('const GanttCosts = (function', 'NS.GanttCosts = GanttCosts;'),
    section('const GanttFinance = (function', 'NS.GanttFinance = GanttFinance;'),
    section('const GanttClaims = (function', 'Object.assign(NS, { GanttClaims });'),
    section('const GanttCodeReview = (function', 'NS.GanttCodeReview = GanttCodeReview;'),
    section('const GanttLimits = (function', 'NS.GanttLimits = GanttLimits;'),
    section('const GanttTasks = (function', 'NS.GanttTasks = GanttTasks;'),
    section('const GanttSettings = (function', 'NS.GanttSettings = GanttSettings;'),
    section('const GanttChecks = (function', 'NS.GanttChecks = GanttChecks;'),
    section('const GanttDomain = (function', 'NS.GanttDomain = GanttDomain;'),
    section('const GanttCharters = (function', 'Object.assign(NS, { GanttCharters });'),
    section('const GanttView = (function', 'NS.GanttView = GanttView;'),
    section('const GanttWork = (function', 'Object.assign(NS, { GanttWork });'),
    section('const GanttLabels = (function', 'Object.assign(NS, { GanttLabels });'),
    section('const GanttItems = (function', 'Object.assign(NS, { GanttItems });'),
  ].join('\n'),
  DESIGN,
);

/** What the bundle's rules answer to this script, which reads its input as `input` and returns a value. */
export function designed(script: string, input: unknown): unknown {
  DESIGN['given'] = JSON.stringify(input);
  const answer: unknown = JSON.parse(
    String(runInContext(`JSON.stringify((function (input) { ${script} })(JSON.parse(given)))`, DESIGN)),
  );
  return answer;
}

/** A value as it crosses JSON, to compare with what the bundle answers. */
export function crossed(value: unknown): unknown {
  const text = JSON.stringify(value, (_key, part: unknown): unknown =>
    part instanceof Map ? Object.fromEntries(new Map<string, unknown>(part)) : part,
  );
  const parsed: unknown = JSON.parse(text);
  return parsed;
}

/** A day from 9 Nov 2026 to 17 Jan 2027. */
export const day = fc.nat({ max: 69 }).map((count) => addDays('2026-11-09', count));
/** A day that may be missing. */
export const someDay = fc.option(day, { nil: null });

/** The key of one of the first six items. */
export const key = fc.nat({ max: 5 }).map((place) => `K-${String(place)}`);

/** Hours to a tenth, up to this many. */
export const tenths = (most: number): fc.Arbitrary<number> => fc.nat({ max: most * 10 }).map((count) => count / 10);

/** An item's parent when it can be one: a tracker hangs nothing under a sub-task. */
export function parentIn(items: readonly { type: string }[], drawn: { parent: string | null }): string | null {
  const parent = drawn.parent === null ? undefined : items[Number(drawn.parent.slice(2))];
  return parent === undefined || parent.type === 'subtask' ? null : drawn.parent;
}

/** The demo studio's plan on Friday 18 Dec 2026, as the server builds it from its invented tracker and team. */
export function buildStudioPlan(): GanttPlan {
  const today = '2026-12-18';
  return buildPlan(sources({ tasks: workOn(today), team: teamFrom(STUDIO.team(today)), today }));
}

/** The problems as text, sorted, each without a `key` of null. */
export function listedProblems(problems: unknown): string[] {
  const all: unknown[] = Array.isArray(problems) ? problems : [];
  return all.map((one) => JSON.stringify(sortedFields(one))).sort();
}

/** A value's fields in the order of their names, all the way down, without a `key` of null. */
function sortedFields(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const fields = Object.entries<unknown>({ ...value }).filter(([name, held]) => name !== 'key' || held !== null);
  return fields.sort(([one], [other]) => (one < other ? -1 : 1)).map(([name, held]) => [name, sortedFields(held)]);
}

/**
 * The problems the design system's rules find in this plan, under these settings.
 *
 * @remarks
 * The page hands the address of a task over as `jiraBase`. Its rules ask no project without end for a milestone's day, a schedule or a charter, by `deadlines` on the project.
 * GanttApp gives them the plan before Settings put it there, so they are given it here as they are written to read it.
 */
export function designedProblems(plan: GanttPlan, settings: Settings): string[] {
  const script = `const s = NS.GanttSettings.clamp(input.settings), V = NS.GanttView;
    const data = Object.assign({}, input.plan, { jiraBase: input.plan.taskUrlBase, byKey: Object.fromEntries(input.plan.items.map((i) => [i.key, i])) });
    return V.onlyVisible(V.visiblePlan(V.withSettings(data, s), s), NS.GanttDomain.warnings(V.withSettings(data, { deadlines: s.deadlines }), s));`;
  return listedProblems(designed(script, { plan, settings }));
}
