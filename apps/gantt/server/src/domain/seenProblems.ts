// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a plan as one person may see it: the one list the page draws and an agent reads.
 *
 * @security a person limited in what they see - the problems are found in the plan already narrowed to them, so neither
 *   their text nor their number tells of a project, person, task or payment beyond it, and none is told of what is
 *   shown to them in part, nor asked for one that is only closed to them; a person's week over the norm and who logged
 *   hours on another's task are told only to one with that person's load, as the plan's events tell it
 * @knownIssue design - to one who is sent a part of a project's work, a parent is told as finished below while an
 *   invoice task of it is open, and a project whose tasks are closed to them counts as an empty one (#829)
 */
import {
  problemSettingsOf,
  taskPlacesOf,
  problemsOf,
  type GanttPlan,
  type IsoDate,
  type Problem,
  type ProblemRule,
  type Settings,
} from '@vikha/domain';
import type { Rights } from './rights.ts';
import { isRuleSeen } from './ruleKinds.ts';
import type { Viewer } from './seen.ts';
import { isLoadProblemSeen } from './seenHours.ts';
import { isItemWhole, isWorkOpen } from './seenItems.ts';

/** The rules that hold only over all the work of a project: an invoice task missing, every sub-task done, the value a milestone has earned. */
const OF_ALL_WORK: ReadonlySet<string> = new Set<ProblemRule>(['noInvoiceTask', 'parentMismatch', 'lowEvm']);

/** Whether the problem is one for them too: a task they are not sent is neither a missing nor an undone one. */
function isSure(rights: Rights, { rule, project = null }: Problem): boolean {
  return !OF_ALL_WORK.has(rule) || isWorkOpen(rights, project);
}

/** Tells whether somebody is told of a problem of this plan. */
function tellerOf({ items }: GanttPlan, rights: Rights): (one: Problem) => boolean {
  const byKey = new Map(items.map((item) => [item.key, item]));
  return (one) => {
    if (!isLoadProblemSeen(rights, one) || !isSure(rights, one)) return false;
    const item = one.key === undefined ? undefined : byKey.get(one.key);
    const isOfTask = item !== undefined && one.payment === undefined;
    if (isOfTask) return isItemWhole(rights, item);
    return isRuleSeen(rights, one.rule, one.project ?? undefined);
  };
}

/** What the problems are found by: the day, the workspace's shared settings (null: none kept), the plan nobody's rights cut. */
interface FoundBy {
  readonly today: IsoDate;
  readonly settings: Settings | null;
  /** Its checks switched off, told to the viewer or not, and where its tasks stand: a week over the norm is judged by them. */
  readonly whole: Pick<GanttPlan, 'checks' | 'items'>;
}

/** The problems of the plan the viewer sees. */
export function problemsSeen(seen: GanttPlan, { rights }: Viewer, { today, settings, whole }: FoundBy): Problem[] {
  const by = { ...problemSettingsOf(settings), places: taskPlacesOf(whole.items) };
  return problemsOf({ ...seen, today, checks: whole.checks ?? [] }, by).filter(tellerOf(seen, rights));
}
