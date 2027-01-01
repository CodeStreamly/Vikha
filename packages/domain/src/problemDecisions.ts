// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems left to act on, by what the team decided (`decisions.ts`), as the design system's `GanttChecks` leaves
 * them on the page: without the checks switched off and the problems said not to be ones.
 *
 * @remarks
 * A problem said not to be one comes back by itself once the facts it rested on change: another date, amount or person.
 * What was said while its rule told other facts is read by those it did tell.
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

/** What hours on another's task rest on: whose it is and who logged them, not how many they are, which grow each day. */
const OF_ELSEWHERE: ReadonlySet<string> = new Set(['assignee', 'who']);

/** Whether what the problem tells under this name is no fact it rests on. */
function isPassing(rule: ProblemRule, name: string): boolean {
  if (rule === 'hoursElsewhere') return !OF_ELSEWHERE.has(name);
  if (name === 'n') return DAILY.has(rule);
  return WORDS.has(name) || (rule === 'lowEvm' && BEHIND_INDEX.has(name));
}

/** What the problem of this rule tells in one fact, as a word: a figure that moves daily by its first digit, several names in one. */
function told(rule: ProblemRule, value: Problem['args'][string] | undefined): string {
  if (typeof value === 'object' && value !== null) return value.join('+');
  return String(MOVING.has(rule) && typeof value === 'number' ? Number(value.toPrecision(1)) : value);
}

/** The facts the problem rests on, as one text to compare. */
export function factsOfProblem({ rule, args }: Problem): string {
  const facts = Object.entries(args).filter(([name, value]) => value !== null && !isPassing(rule, name));
  return facts
    .map(([name, value]) => `${name}=${told(rule, value)}`)
    .sort()
    .join(';');
}

/**
 * Whether the word was said on the facts this rule told before, which are still so.
 *
 * @remarks
 * Hours on another's task told who logged the most, a long block its limit alone: of one that began on the day of the
 * word or later it cannot have been said, for that one was not too long yet. No other rule tells a limit.
 */
function isSaidBefore({ facts, at }: Dismissal, { rule, args }: Problem): boolean {
  const kept = new Map(facts.split(';').map((fact) => [fact.replace(/=.*/su, ''), fact.replace(/[^=]*=/u, '')]));
  const isStill = (name: string): boolean => kept.get(name) === told(rule, args[name]);
  if (rule === 'hoursElsewhere') return isStill('assignee') && isStill('person');
  return !kept.has('since') && isStill('limit') && told(rule, args['since']) < at.slice(0, 10);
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

/** Whether the word is on this problem as it is now: of its rule and project, and on its facts. */
function isSaidOf(one: Dismissal, problem: Problem): boolean {
  const { rule, project = null } = problem;
  if (one.rule !== rule || one.project !== project) return false;
  return one.facts === factsOfProblem(problem) || isSaidBefore(one, problem);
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
    return last !== undefined && !last.returned && isSaidOf(last, problem);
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
  const now = new Map(problems.map((problem) => [problem.id, problem]));
  const isOfNow = (one: Dismissal): boolean => {
    const problem = now.get(saidOf(one));
    return problem !== undefined && isSaidOf(one, problem);
  };
  const standing = new Set([...lastOf(dismissed, saidOf).values()].filter(isOfNow).map(saidOf));
  return dismissed.filter((one) => isOfNow(one) && standing.has(saidOf(one)));
}
