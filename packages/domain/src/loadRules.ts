// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The load's rules as Settings keeps them, made safe as the design system's `GanttSettings.clamp` makes them.
 *
 * @remarks
 * A number setting is rounded into its bounds, and one that is no number keeps its default; a person's hours a month
 * count only as a whole number from 0 to 300; the people switched off are the ids in the list. Nothing set is the
 * defaults: six weeks ahead, underload below 70 % of the norm, overload above 100 %.
 */
import type { LoadRules } from './load.ts';
import type { Settings } from './settings.ts';

/** A number setting's default and bounds, both ends included. */
export type Bounded = readonly [fallback: number, lowest: number, highest: number];

/** How many weeks ahead the load is checked: 1 to 26, six by default. */
const HORIZON_WEEKS: Bounded = [6, 1, 26];

/** The per cent of the norm below which a week is underload: 0 to 95, 70 by default. */
const LOAD_UNDER: Bounded = [70, 0, 95];

/** The per cent of the norm above which a week is overload: 100 to 200, 100 by default. */
const LOAD_OVER: Bounded = [100, 100, 200];

/** The most working hours a month a person may be given. */
const MOST_HOURS_MONTH = 300;

/** A number setting rounded into its bounds; its default when it is no number. */
export function bounded(value: unknown, [fallback, lowest, highest]: Bounded): number {
  const rounded = Math.round(Number(value));
  return Number.isFinite(rounded) ? Math.min(highest, Math.max(lowest, rounded)) : fallback;
}

/**
 * The fields of a setting by name: an object's, a list's by place; a number or a yes-no has none, a word its letters.
 *
 * @remarks
 * A word's letters name no person and hold no hours, so reading them is reading nothing, as the design system does.
 */
function fieldsOf(value: unknown): Map<string, unknown> {
  const fields: [string, unknown][] = Object.entries(value ?? {});
  return new Map(fields);
}

/** A person's hours a month when they are a whole number within bounds; none otherwise. */
function hoursOf(person: unknown): number[] {
  const hours = fieldsOf(person).get('hours');
  const count = Number(hours);
  return hours !== null && Number.isInteger(count) && count >= 0 && count <= MOST_HOURS_MONTH ? [count] : [];
}

/** Whether a value is a list, of whatever it holds. */
function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** The texts of a list, whatever else is in it; none of what is no list. */
export function textsIn(value: unknown): string[] {
  return isList(value) ? value.filter((one) => typeof one === 'string') : [];
}

/** The load's rules from the shared settings; the defaults where none are kept. */
export function loadRulesOf(settings: Settings | null): LoadRules {
  const kept = new Map(Object.entries(settings ?? {}));
  const people = [...fieldsOf(kept.get('people'))].flatMap(([id, person]) =>
    hoursOf(person).map((h) => [id, h] as const),
  );
  return {
    loadUnder: bounded(kept.get('loadUnder'), LOAD_UNDER),
    loadOver: bounded(kept.get('loadOver'), LOAD_OVER),
    horizonWeeks: bounded(kept.get('horizonWeeks'), HORIZON_WEEKS),
    hoursMonth: new Map(people),
    hiddenPeople: textsIn(kept.get('hiddenPeople')),
  };
}
