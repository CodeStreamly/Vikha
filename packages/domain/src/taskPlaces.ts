// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where the tasks of a plan stand, for the hours logged on one that whoever reads the plan is not sent. */
import type { GanttItem } from './plan.ts';

/** The project each task stands on, by its key; null for one of none. */
export type TaskPlaces = ReadonlyMap<string, string | null>;

/** Where these tasks stand. */
export function taskPlacesOf(items: readonly Pick<GanttItem, 'key' | 'project'>[]): TaskPlaces {
  return new Map(items.map(({ key, project }) => [key, project]));
}
