// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What of the shared settings decides the plan's problems, made safe as the design system's `GanttSettings.clamp` makes
 * it: how long a task may stay blocked, how many days ahead a milestone is near, the load's limits, the projects and
 * people switched off, and the projects without end.
 */
import type { LoadRules } from './load.ts';
import { bounded, loadRulesOf, textsIn, type Bounded } from './loadRules.ts';
import type { TaskPlaces } from './taskPlaces.ts';
import type { Settings, SettingValue } from './settings.ts';

/** The settings the problems are found by. */
export interface ProblemSettings {
  /** The working days a task may stay blocked before it is a problem. */
  readonly blockedLimit: number;
  /** The calendar days before a milestone's day from which its open work must have somebody assigned. */
  readonly soonDays: number;
  readonly load: LoadRules;
  /** The projects switched off: none of their problems is told. */
  readonly hiddenProjects: readonly string[];
  /** Whether a project with no milestone and nothing left to do is switched off too. */
  readonly isEmptyHidden: boolean;
  /** The projects run without end: asked for no milestone's day, no schedule and no charter. */
  readonly ongoing: ReadonlySet<string | null>;
  /** Where the tasks stand that hours were logged on and the plan does not hold; none are known when left out. */
  readonly places?: TaskPlaces;
}

/** The working days a task may stay blocked: 1 to 20, three by default. */
const BLOCKED_LIMIT: Bounded = [3, 1, 20];

/** The calendar days ahead a milestone is near: 1 to 60, two weeks by default. */
const SOON_DAYS: Bounded = [14, 1, 60];

/** The projects Settings runs without end, from its map of how each project is run. */
function ongoingIn(deadlines: SettingValue | undefined): ReadonlySet<string> {
  const run: [string, unknown][] = Object.entries(deadlines ?? {});
  return new Set(run.filter(([, kind]) => kind === 'ongoing').map(([project]) => project));
}

/** The problems' settings from the shared ones; the defaults where none are kept. */
export function problemSettingsOf(settings: Settings | null): ProblemSettings {
  const kept = new Map(Object.entries(settings ?? {}));
  return {
    blockedLimit: bounded(kept.get('blockedLimit'), BLOCKED_LIMIT),
    soonDays: bounded(kept.get('soonDays'), SOON_DAYS),
    load: loadRulesOf(settings),
    hiddenProjects: textsIn(kept.get('hiddenProjects')),
    isEmptyHidden: kept.get('emptyProjects') === 'hide',
    ongoing: ongoingIn(kept.get('deadlines')),
  };
}
