// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's own rules, run from the vendored bundle's source in an empty context, and what plans drawn at
 * random are made of: for the tests that hold the shared domain to what the page shows.
 *
 * @remarks
 * The bundle marks each file it is made of. Those that hold its rules run whole, in the bundle's own order, and none of
 * the parts it draws: a rule the bundle no longer has is an error in the script that asks for it.
 */
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { fc } from '@fast-check/vitest';
import { addDays, LINK_KINDS, type GanttPlan, type TaskLink } from '@vikha/domain';
import { buildPlan } from '../src/domain/plan.ts';
import { teamFrom } from '../src/domain/team.ts';
import { STUDIO } from '../src/infrastructure/demo/content.ts';
import { workOn } from '../src/infrastructure/demo/work.ts';
import { REPOSITORY, sources } from './support.ts';

/** The design system's bundle, as vendored. */
const BUNDLE = readFileSync(new URL('apps/gantt/design-system/bundle.js', REPOSITORY), 'utf8');

/** A file of the bundle that holds rules: one of its data, or what a page shows of a plan; the rest are parts it draws. */
const RULES = /^\/\/ src\/(?:data\/|screens\/viewModel\.js$)/mu;

/** An empty context holding the bundle's rules under `NS`, as the page's bundle holds them; none of them draws, so React is there only to be named. */
const DESIGN = createContext({ NS: {}, given: '', React: { createContext: () => null } });
runInContext(
  BUNDLE.split(/^(?=\/\/ src\/)/mu)
    .filter((file) => file.search(RULES) === 0)
    .join(''),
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

/** Up to this many links between tasks of these keys, more than half of them of the kind a plan's days are read by. */
export function linksOver(keys: readonly string[], most: number): fc.Arbitrary<TaskLink[]> {
  const kind = fc.oneof(fc.constant('startAfterEnd'), fc.constantFrom(...LINK_KINDS.map(({ id }) => id)));
  const link = fc.tuple(kind, fc.constantFrom(...keys), fc.constantFrom(...keys)).filter(([, from, to]) => from !== to);
  return fc
    .array(link, { maxLength: most })
    .map((all) =>
      all.map(([id, from, to], place) => ({ id: `L-${String(place)}`, kind: id, from, to, by: null, at: null })),
    );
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
