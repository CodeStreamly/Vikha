// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the invented studio decided about its plan's problems when the demo was made, each through its use case: a check
 * switched off in one project, a problem that is not one, and its task marked as the team's.
 */
import { ROLE_TEMPLATES, type GanttItem, type Problem, type ProblemRule } from '@vikha/domain';
import type { Asker } from './author.ts';
import { decideCheck, decideProblem, markItem } from './decisions.ts';
import { wholePlan } from './planReading.ts';
import type { Clock, DecisionsStore, DemoContent, TeamSource } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** The parts the decisions are made through. */
export interface DecidingParts {
  readonly plans: PlanService;
  readonly decisions: DecisionsStore;
  readonly clock: Clock;
  readonly team: TeamSource;
}

/** What a decision of the demo is made over: where it is judged and kept, by whom and why. */
interface Deciding {
  readonly sources: Parameters<typeof decideCheck>[0];
  readonly asker: Asker;
  readonly said: { readonly by: string; readonly comment: string };
}

/** The check of the problem's rule switched off in its project. */
async function switchOff({ sources, asker, said }: Deciding, { rule, project = null }: Problem): Promise<void> {
  const change = { ...said, action: 'check.off' as const, summary: `Switched off the check ${rule}` };
  await decideCheck(sources, { rule, project }, { asker, change });
}

/** The problem said not to be one, and its task, when it is about one, marked as the team's. */
async function dismiss(
  { sources, asker, said }: Deciding,
  problem: Problem,
  items: readonly GanttItem[],
): Promise<void> {
  const change = { ...said, action: 'problem.dismiss' as const, summary: `Not a problem: ${problem.id}` };
  await decideProblem(sources, problem, { asker, change });
  const task = items.find(({ key, type }) => key === problem.key && type !== 'epic');
  if (task === undefined) return;
  const marking = { ...said, action: 'item.mark' as const, summary: `${task.key} is the whole team’s` };
  await markItem(sources, { key: task.key, mark: 'shared', on: true }, { asker, change: marking });
}

/** Decide about the demo's problems as the PM, for this reason; a rule that found nothing that day is passed over. */
export async function decideDemo(parts: DecidingParts, content: DemoContent, comment: string): Promise<void> {
  const { plans, decisions, clock, team } = parts;
  const copy = { held: () => null, team: () => team.read() };
  const sources = { plans, decisions, clock, copy, settings: { read: () => Promise.resolve(null) } };
  const asker = { access: ROLE_TEMPLATES.owner, email: null };
  const deciding = { sources, asker, said: { by: content.seat, comment } };
  const { plan, problems } = await wholePlan(sources, asker);
  const found = (sought: ProblemRule): Problem | undefined => problems.find(({ rule }) => rule === sought);
  const [off, dismissed] = [found(content.decided.off), found(content.decided.dismissed)];
  if (off !== undefined) await switchOff(deciding, off);
  if (dismissed !== undefined) await dismiss(deciding, dismissed, plan.items);
}
