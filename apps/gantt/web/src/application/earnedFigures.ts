// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The earned value GanttApp draws: the shared domain's figures of the scope it asks for, in the design system's shape.
 *
 * @remarks
 * Everything is in hours: no plan of ours holds a project run without estimates, which the design system would measure
 * by plan rows, so its `basis` is always hours and nothing is told `apart`.
 */
import { earnedFiguresOf } from '@vikha/domain';
import type { EarnedFigures, ValueScope } from '@vikha/domain';
import type { EvmFigures, GanttDataShape, GanttRulesHost } from '../../../design-system/index.d.ts';

/** The scope GanttApp names: the company, one project or several, a milestone, or a task by its key. */
type AskedScope = Parameters<NonNullable<GanttRulesHost['evm']>>[1];

/** The figures with what they are counted in, which the bundle reads and its types leave out. */
interface DrawnFigures extends EvmFigures {
  readonly basis: 'hours';
}

/** The figures worked out so far, plan by plan and scope by scope. */
const DRAWN = new WeakMap<GanttDataShape, Map<string, DrawnFigures | null>>();

/** The scope in the shared domain's words. */
function scopeOf(scope: AskedScope): ValueScope {
  if ('project' in scope) return { projects: [scope.project].flat() };
  if ('epic' in scope) return { milestone: scope.epic };
  return 'key' in scope ? { task: scope.key } : scope;
}

/** The figures under the names the design system draws them by. */
function drawn(figures: EarnedFigures): DrawnFigures {
  const { planned: pv, earned: ev, actual: ac, budget: bac, ahead: sv, saved: cv, spi, cpi } = figures;
  const { forecast: eac, toSpend: etc, spare: vac, donePercent: pct, isOngoing } = figures;
  return {
    ...{ basis: 'hours', apart: null, ongoing: isOngoing, bac, pv, ev, ac, sv, cv, spi, cpi, eac, etc, vac, pct },
    milestones: figures.milestones.map(({ key, title, due, isLate }) => ({ key, title, x: due, late: isLate })),
    curve: figures.curve.map(({ planned, earned, actual, ...week }) => ({
      ...week,
      pv: planned,
      ev: earned,
      ac: actual,
    })),
  };
}

/** The figures of a scope of this plan; null when nothing in it is estimated. */
function figuresIn(plan: GanttDataShape, scope: AskedScope): DrawnFigures | null {
  const ongoing = plan.projects.filter(({ deadlines }) => deadlines === 'ongoing').map(({ id }) => id);
  const figures = earnedFiguresOf(plan, new Set(ongoing))(scopeOf(scope));
  return figures === null ? null : drawn(figures);
}

/**
 * The earned value of a scope of the plan GanttApp draws; null when nothing in it is estimated.
 *
 * @perf GanttApp asks for every milestone and project at each draw, and a company's curve reads every task for every
 *   week: each scope is worked out once for a plan, as the design system's own rule does
 */
export function earnedFigures(plan: GanttDataShape, scope: AskedScope): DrawnFigures | null {
  const held = DRAWN.get(plan) ?? new Map<string, DrawnFigures | null>();
  DRAWN.set(plan, held);
  const asked = JSON.stringify(scope);
  const known = held.get(asked);
  if (known !== undefined) return known;
  const figures = figuresIn(plan, scope);
  held.set(asked, figures);
  return figures;
}
