// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a plan as one person may see it: the one list the page draws and an agent reads.
 *
 * @security a person limited in what they see - the problems are found in the plan already narrowed to them, so neither
 *   their text nor their number tells of a project, person, task or payment beyond it; a person's week over the norm
 *   and who logged hours on another's task are told only to one with the load area, as the plan's events tell it
 */
import {
  problemSettingsOf,
  problemsOf,
  type GanttPlan,
  type IsoDate,
  type Problem,
  type Settings,
} from '@vikha/domain';
import type { Viewer } from './seen.ts';

/** The problems that say how much a person works: a week over the norm, and whose hours are on another's task. */
const OF_LOAD: ReadonlySet<Problem['rule']> = new Set(['overNorm', 'hoursElsewhere']);

/** The problems on this day of the plan the viewer sees, by the workspace's shared settings (null: none kept). */
export function problemsSeen(
  seen: GanttPlan,
  { access }: Viewer,
  { today, settings }: { readonly today: IsoDate; readonly settings: Settings | null },
): Problem[] {
  const found = problemsOf({ ...seen, today }, problemSettingsOf(settings));
  return access.areas.load === 'none' ? found.filter(({ rule }) => !OF_LOAD.has(rule)) : found;
}
