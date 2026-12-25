// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a check of the plan's problems takes and gives: the limits GanttApp hands it, a problem as the server sends it. */
import type { GanttCheckOptions, GanttWarning } from '../../design-system/index.d.ts';

/** The problem of a task past its due day, 1 Dec 2026, as the server sends it. */
export function makeWarning(over: Partial<GanttWarning> = {}): GanttWarning {
  const args = { due: '2026-12-01', status: 'To Do' };
  return { id: 'overdue:DEMO-1', rule: 'overdue', msg: 'overdue', key: 'DEMO-1', project: 'p1', args, ...over };
}

/** The limits GanttApp hands a check, at the design system's defaults. */
export function makeCheckOptions(over: Partial<GanttCheckOptions> = {}): GanttCheckOptions {
  const load = { loadUnder: 70, loadOver: 100, hoursMissing: 50, reviewHours: 1 };
  return { ...load, blockedLimit: 3, lateDays: 2, horizonWeeks: 6, soonDays: 14, ...over };
}
