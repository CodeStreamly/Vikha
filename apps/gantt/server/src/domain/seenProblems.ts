// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a plan as one person may see it: the one list the page draws and an agent reads.
 *
 * @security a person limited in what they see - the problems are found in the plan already narrowed to them, so neither
 *   their text nor their number tells of a project, person, task or payment beyond it, and none is told of what is
 *   shown to them in part, nor asked for one that is only closed to them; a person's week over the norm and who logged
 *   hours on another's task are told only to one with that person's load, as the plan's events tell it
 */
import {
  problemSettingsOf,
  problemsOf,
  type GanttPlan,
  type IsoDate,
  type Problem,
  type Settings,
} from '@vikha/domain';
import type { Rights } from './rights.ts';
import { isRuleSeen } from './ruleKinds.ts';
import type { Viewer } from './seen.ts';
import { isLoadProblemSeen } from './seenHours.ts';
import { isItemWhole, isWorkOpen } from './seenItems.ts';

/** Whether a problem that a record is not there is one for them too: a task they are not sent is no missing one. */
function isMissingSure(rights: Rights, { rule, project = null }: Problem): boolean {
  return rule !== 'noInvoiceTask' || isWorkOpen(rights, project);
}

/** Tells whether somebody is told of a problem of this plan. */
function tellerOf({ items }: GanttPlan, rights: Rights): (one: Problem) => boolean {
  const byKey = new Map(items.map((item) => [item.key, item]));
  return (one) => {
    if (!isLoadProblemSeen(rights, one)) return false;
    const item = one.key === undefined ? undefined : byKey.get(one.key);
    const isOfTask = item !== undefined && one.payment === undefined;
    if (isOfTask) return isItemWhole(rights, item);
    return isRuleSeen(rights, one.rule, one.project ?? undefined) && isMissingSure(rights, one);
  };
}

/** The problems on this day of the plan the viewer sees, by the workspace's shared settings (null: none kept). */
export function problemsSeen(
  seen: GanttPlan,
  { rights }: Viewer,
  { today, settings }: { readonly today: IsoDate; readonly settings: Settings | null },
): Problem[] {
  return problemsOf({ ...seen, today }, problemSettingsOf(settings)).filter(tellerOf(seen, rights));
}
