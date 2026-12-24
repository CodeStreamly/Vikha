// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's problem list as GanttApp finds it, run from the vendored bundle's own source: its checks, each
 * replaced by the page's where the page gives one; and a problem as the server sends it.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import type { GanttDataShape, GanttRulesHost, GanttWarning } from '../../design-system/index.d.ts';
import type { PlanProblems } from '../src/domain/plan.ts';

/** The repository's root, as git names it: the same for a copy of the page's folder inside the repository. */
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: import.meta.dirname, encoding: 'utf8' });

/** The bundle's modules the list is found by, each from where it opens to where it is named. */
const MODULES = [
  ['function dayNum(iso)', 'NS.GanttDates = GanttDates;'],
  ['const GanttIndex = (function', 'NS.GanttIndex = GanttIndex;'],
  ['const GanttRules = (function', 'NS.GanttRules = GanttRules;'],
  ['const GanttMoney = (function', 'NS.GanttMoney = GanttMoney;'],
  ['const GanttPay = (function', 'NS.GanttPay = GanttPay;'],
  ['const GanttDomain = (function', 'NS.GanttDomain = GanttDomain;'],
  ['const GanttCharters = (function', 'Object.assign(NS, { GanttCharters });'],
] as const;

/** The source of those modules; an Error when the bundle no longer holds one. */
function modulesSource(): string {
  const bundle = readFileSync(`${ROOT.trim()}/apps/gantt/design-system/bundle.js`, 'utf8');
  return MODULES.map(([start, end]) => {
    const from = bundle.indexOf(start);
    const to = bundle.indexOf(end, from);
    if (from < 0 || to < 0) throw new Error(`The design system's bundle no longer holds «${start}»`);
    return bundle.slice(from, to + end.length);
  }).join('\n');
}

/** The ids of the problems GanttApp lists of this plan when the page gives it these rules (none: by its own checks alone). */
export function problemsListed(plan: GanttDataShape & Partial<PlanProblems>, rules: GanttRulesHost | null): string[] {
  const context = createContext({ NS: {}, plan, rules });
  const listed = `NS.GanttDomain.warnings(rules ? NS.GanttDomain.carry(plan, rules) : plan, {}).map((w) => w.id).join()`;
  const script = [modulesSource(), listed].join(' ');
  return String(runInContext(script, context)).split(',');
}

/** The problem of a task past its due day, 1 Dec 2026, as the server sends it. */
export function makeWarning(over: Partial<GanttWarning> = {}): GanttWarning {
  const args = { due: '2026-12-01', status: 'To Do' };
  return { id: 'overdue:DEMO-1', rule: 'overdue', msg: 'overdue', key: 'DEMO-1', project: 'p1', args, ...over };
}
