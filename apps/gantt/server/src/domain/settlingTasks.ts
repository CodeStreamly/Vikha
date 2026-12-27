// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the server alone says of a task kept in Vikha once its form is as asked: what of the form its level keeps, the day
 * its estimate was fixed, the day it closed, and who took it off the agents.
 */
import { drawnMeaning, isBeforeStart, taskKept, type IsoDate, type TaskDraft } from '@vikha/domain';
import { dayOf } from './days.ts';
import type { OwnTask, Standing } from './ownTasks.ts';
import type { ChangeMade } from './taskLines.ts';

/** When a task's estimate was fixed, and the hours left then. */
interface Fixing extends Pick<OwnTask, 'estimateAt'>, Pick<TaskDraft, 'remaining'> {}

/** The estimate fixed on this day when work with one is going on and none was fixed before: the hours left start as the whole. */
function fixing(draft: TaskDraft, { status }: Standing, day: IsoDate): Fixing {
  const { estimate, remaining } = draft;
  const isGoing = estimate !== null && !isBeforeStart(status.means) && status.means !== 'canceled';
  return isGoing ? { estimateAt: day, remaining: remaining ?? estimate } : { estimateAt: null, remaining };
}

/** The task as it is kept once its form says this and it stands there. */
export function settled(task: OwnTask, standing: Standing, { by, at }: Pick<ChangeMade, 'by' | 'at'>): OwnTask {
  const { type, status } = standing;
  const draft = taskKept(task.draft, type.level, status.means);
  const isFixed = type.level === 'sub' && task.estimateAt !== null;
  const { remaining, estimateAt } = isFixed
    ? { remaining: draft.remaining, estimateAt: task.estimateAt }
    : fixing(draft, standing, dayOf(at));
  return {
    ...task,
    draft: { ...draft, remaining },
    estimateAt,
    closed: drawnMeaning(status.means).cat === 'done' ? (task.closed ?? dayOf(at)) : null,
    agentsBy: draft.agents === false ? (task.agentsBy ?? { by, at }) : null,
  };
}
