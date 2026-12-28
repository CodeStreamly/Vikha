// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems left to act on, by what the team decided (`decisions.ts`), as the design system's `GanttChecks` leaves
 * them on the page: without the checks switched off and the problems said not to be ones.
 *
 * @remarks
 * A problem said not to be one comes back by itself once the facts it rested on change: another date, amount or person.
 */
import type { AccessArea } from './access.ts';
import type { CheckDecision, Dismissal } from './decisions.ts';
import type { Problem, ProblemRule } from './problem.ts';

/** The rules about money: only one who edits it decides about them. */
const OF_MONEY = rules('payOverdue', 'payUnconfirmed', 'payPartly', 'invoiceDate', 'noInvoiceTask', 'noRate');

/** The rules whose `n` counts days to or from today: the same problem a day later. */
const DAILY = rules('payOverdue', 'payUnconfirmed', 'payPartly', 'blockedLong', 'noAssignee');

/** The rules whose figures move with each day's work: they count by their first digit. */
const MOVING = rules('lowEvm', 'overNorm');

/** The names and texts a problem tells: a new name is the same problem. */
const WORDS: ReadonlySet<string> = new Set(['ms', 'title', 'name', 'source', 'text', 'note']);

/** The figures behind the indexes of `lowEvm`, which the indexes tell. */
const BEHIND_INDEX: ReadonlySet<string> = new Set(['ev', 'pv', 'ac']);

/** These rules, to be asked whether one is among them. */
function rules(...named: ProblemRule[]): ReadonlySet<string> {
  return new Set(named);
}

/** The area of the workspace whose editors decide about the problems of this rule. */
export function areaOfRule(rule: string): AccessArea {
  return OF_MONEY.has(rule) ? 'money' : 'chart';
}

/** Whether what the problem tells under this name is no fact it rests on. */
function isPassing(rule: ProblemRule, name: string): boolean {
  if (name === 'n') return DAILY.has(rule);
  return WORDS.has(name) || (rule === 'lowEvm' && BEHIND_INDEX.has(name));
}

/** The facts the problem rests on, as one text to compare. */
export function factsOfProblem({ rule, args }: Problem): string {
  const told = Object.entries(args).filter(([name, value]) => value !== null && !isPassing(rule, name));
  return told
    .map(([name, value]) => {
      const isRounded = MOVING.has(rule) && typeof value === 'number';
      return `${name}=${String(isRounded ? Number(value.toPrecision(1)) : value)}`;
    })
    .sort()
    .join(';');
}

/** The last of these decisions about each thing, by the key each is about. */
function lastOf<D extends { readonly at: string }>(
  decisions: readonly D[],
  keyOf: (one: D) => string,
): ReadonlyMap<string, D> {
  const last = new Map<string, D>();
  for (const one of decisions) {
    const before = last.get(keyOf(one));
    if (before === undefined || one.at >= before.at) last.set(keyOf(one), one);
  }
  return last;
}

/** The blocker a problem's facts name. */
const BLOCKER = /blocker=(?<key>[^;]+)/u;

/**
 * The id of the problem a dismissal is about.
 *
 * @remarks
 * One of a task before its blocker, kept under the id of the task alone, is of the blocker its facts name.
 */
function saidOf({ id, facts }: Dismissal): string {
  const blocker = BLOCKER.exec(facts)?.groups?.['key'];
  return blocker === undefined || id.endsWith(`:${blocker}`) ? id : `${id}:${blocker}`;
}

/** The check of a rule in a project, or (null) in the whole workspace, as one key. */
function checkKey(rule: string, project: string | null): string {
  return JSON.stringify([rule, project]);
}

/** The projects the check of this rule is switched off for by these decisions, each by itself. */
export function projectsOff(rule: ProblemRule, checks: readonly CheckDecision[] = []): ReadonlySet<string> {
  const ofRule = checks.filter((one) => one.rule === rule);
  const off = [...lastOf(ofRule, ({ project }) => checkKey(rule, project)).values()].filter(({ on }) => !on);
  return new Set(off.map(({ project }) => project).filter((project) => project !== null));
}

/** The rule, the project and the facts somebody's word is about, as one key. */
function wordKey({ rule, project, facts }: Pick<Dismissal, 'rule' | 'project' | 'facts'>): string {
  return JSON.stringify([rule, project, facts]);
}

/** What a word on this problem as it is now is about, as one key. */
function problemKey(problem: Problem): string {
  const { rule, project = null } = problem;
  return wordKey({ rule, project, facts: factsOfProblem(problem) });
}

/** What the team decided: the checks and the problems, each in the order of the decisions. */
interface Decisions {
  readonly checks?: readonly CheckDecision[];
  readonly dismissed?: readonly Dismissal[];
}

/** The problems left to act on by these decisions. */
export function openProblems(problems: readonly Problem[], { checks = [], dismissed = [] }: Decisions): Problem[] {
  const switches = lastOf(checks, ({ rule, project }) => checkKey(rule, project));
  const isOff = (rule: string, project: string | null): boolean => switches.get(checkKey(rule, project))?.on === false;
  const said = lastOf(dismissed, saidOf);
  const isDismissed = (problem: Problem): boolean => {
    const last = said.get(problem.id);
    return last !== undefined && !last.returned && wordKey(last) === problemKey(problem);
  };
  return problems.filter((problem) => {
    const { rule, project = null } = problem;
    return !isOff(rule, null) && !isOff(rule, project) && !isDismissed(problem);
  });
}

/**
 * What was said of these problems as each is now: every word on its facts, of a problem whose last word is on them too.
 *
 * @remarks
 * With the last word on other facts nothing is told of the problem: an earlier one alone would be taken for the last.
 *
 * @invariant told with the problems themselves, it says no fact beyond them.
 */
export function dismissalsOf(problems: readonly Problem[], dismissed: readonly Dismissal[]): Dismissal[] {
  const now = new Map(problems.map((problem) => [problem.id, problemKey(problem)]));
  const isOfNow = (one: Dismissal): boolean => now.get(saidOf(one)) === wordKey(one);
  const standing = new Set([...lastOf(dismissed, saidOf).values()].filter(isOfNow).map(saidOf));
  return dismissed.filter((one) => isOfNow(one) && standing.has(saidOf(one)));
}
