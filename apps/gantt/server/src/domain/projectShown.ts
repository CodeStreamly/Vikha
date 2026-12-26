// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project the workspace knows as the chart and the answer to a change of it show it.
 */
import type { GanttProject, ProjectLogEntry } from '@vikha/domain';
import type { KnownProject, ProjectStep } from './projects.ts';

/** What a project of the chart says of itself: what it is called, the names it had and its history. */
export type ProjectShown = Omit<GanttProject, 'priority' | 'team'>;

/** A line of a history with its place there, where there is anything to go back to. */
function lineShown({ before, ...line }: ProjectStep, step: number): ProjectLogEntry {
  return before === undefined ? line : { ...line, before: { ...before, step } };
}

/** The project as the chart names it; what it has none of is left out. */
export function projectShown({ id, name, code, own, formerNames, log = [] }: KnownProject): ProjectShown {
  return {
    id,
    name,
    ...(code === undefined ? {} : { code }),
    ...(own === undefined ? {} : { own: true, ...own }),
    ...(formerNames.length > 0 ? { formerNames: [...formerNames] } : {}),
    ...(log.length > 0 ? { log: log.map(lineShown) } : {}),
  };
}
