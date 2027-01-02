// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools that read the plan: the plan, its payments and its procurements, whole or only what is asked for,
 * and the refresh, which answers with the plan or with what it brought.
 *
 * @remarks
 * Every filter is optional, and without one a tool answers with everything the caller's person may see. With one the
 * answer carries `filter`: what was applied, how many records were left out of those the person may see, and what was
 * named and is not known. The rules of what a filter keeps are the shared domain's (`filterPlan`).
 */
import type { LeftOut, TaskStatus } from '@vikha/domain';
import { z } from 'zod';
import { NoLongerInError } from '../application/author.ts';
import {
  leftToAct,
  planSources,
  readPlan,
  refreshingAnyway,
  refreshPlan,
  refreshSummary,
} from '../application/planReading.ts';
import { OF_COSTS, OF_PAYMENTS } from '../domain/needs.ts';
import type { Narrowed, PlanAsk } from '../domain/planAsk.ts';
import { RefusedError } from '../domain/recording.ts';
import { readerOf, type Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { ADDS, READS, tool } from './agentToolSpec.ts';
import { firstLine } from './bodies.ts';
import type { Services } from './services.ts';

/** The statuses a task may have. */
const STATUSES = ['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'] as const satisfies TaskStatus[];

/** Names or ids to choose by: at least one, each a short text. */
export const CHOSEN = z.array(z.string().min(1).max(200)).min(1).max(100);

/** The filter by the projects a record is of. */
export const PROJECTS_CHOSEN = CHOSEN.optional().describe(
  'Projects, each by its id, its name, its code or a former name',
);

/** The filters every part of the plan answers to: its projects and a period. */
const PLACED = {
  projects: PROJECTS_CHOSEN,
  from: z.iso.date().optional().describe('First day of the period, included; left out: no start'),
  to: z.iso.date().optional().describe('Last day of the period, included; left out: no end'),
};

/** The filter by whose a record is. */
const PEOPLE = CHOSEN.optional();

/** What may be asked of the plan. */
const PLAN_ASK = z.object({
  ...PLACED,
  people: PEOPLE.describe('Only tasks assigned to these people and procurements they own, by id (read_people)'),
  mine: z.boolean().optional().describe('The same for the person you act for'),
  task: z.string().min(1).max(200).optional().describe('One task by its key'),
  statuses: z.array(z.enum(STATUSES)).min(1).optional().describe('Only tasks in these statuses'),
  overdue: z
    .boolean()
    .optional()
    .describe(
      'Only tasks overdue today, as the page counts them: past their due day or, with none of their own, past their ' +
        'milestone’s; not done, canceled, ongoing or a sub-task',
    ),
  dueBefore: z.iso.date().optional().describe('Only tasks due earlier than this day, done ones too'),
});

/** What may be asked of the procurements. */
const COSTS_ASK = z.object({ ...PLACED, people: PEOPLE.describe('Only those these people own, by id (read_people)') });

/** What a refresh may be asked to answer with. */
const REFRESH_ASK = z.object({
  answer: z
    .enum(['plan', 'summary'])
    .default('plan')
    .describe('plan: the rebuilt plan and its problems; summary: only what the refresh brought'),
});

/** The plan the caller's person may see, with only what is asked for. */
function planFor(services: Services, ask: PlanAsk, caller: Caller): ReturnType<typeof readPlan> {
  return readPlan(planSources(services), ask, readerOf(caller));
}

/** These parts of the plan; with a filter, what it did to them alone. */
function partsRead(parts: Partial<Record<keyof LeftOut, unknown>>, filter: Narrowed | undefined): unknown {
  if (filter === undefined) return parts;
  const leftOut = Object.entries<number>({ ...filter.leftOut }).filter(([part]) => part in parts);
  return { ...parts, filter: { ...filter, leftOut: Object.fromEntries(leftOut) } };
}

/** The plan pulled again, or as it is kept where no tracker is connected; a failed pull is reported and told as the page's. */
async function refreshed(
  services: Services,
  { answer }: z.infer<typeof REFRESH_ASK>,
  caller: Caller,
): Promise<unknown> {
  const sources = refreshingAnyway(planSources(services));
  const { again } = readerOf(caller);
  try {
    return answer === 'summary' ? await refreshSummary(sources, again) : leftToAct(await refreshPlan(sources, again));
  } catch (error) {
    if (error instanceof NoLongerInError) throw error;
    services.reporter.report(error, { source: 'mcp' });
    throw new RefusedError(`The refresh failed: ${firstLine(error)}`);
  }
}

/** The tools that read the plan and its money. */
export const READINGS: readonly Registering[] = [
  tool({
    ...{ name: 'read_plan', title: 'Read the plan and its problems', hints: READS, input: PLAN_ASK },
    description:
      'The plan as the chart draws it; its problems left to act on, the very list the page shows for this person, each ' +
      'with its rule, what it is about and its figures (problems), those the team decided about left out (the plan’s ' +
      'checks, dismissed and marks say who decided and why); and what could not be read or placed while building it ' +
      '(notes). The whole plan is long: name only what the question needs. A project: projects. One task: task. The ' +
      'person’s own tasks: mine. A colleague’s: people. A month or week: from and to. What is late: overdue. Filters ' +
      'given together must all hold; a parent does not come with its children. A task’s blockedBy names the tasks ' +
      'that block it, its began the day its work began, null while it has not begun, or no day of it is known; one ' +
      'kept in Vikha has its priority and its labels, null for none. Descriptions and comments are left out: ' +
      'read_task gives one task whole. Payments and procurements come with a project or a period, not with a filter ' +
      'of tasks, and a problem with the task or payment it is about. The answer’s filter says what was applied, how ' +
      'much was left out and what is not known. ' +
      'asOf says when the tasks were read, in the time zone of sync; sync.error, when there, says why reading them ' +
      'again failed or, where sync.failure is part, that only some of the chosen projects were read then. A person ' +
      'with nameOnly is there only because a history names them: nothing of theirs is told or can be changed.',
    run: planFor,
  }),
  tool({
    ...{ name: 'read_payments', title: 'Read the payments and their receipts', hints: READS, need: OF_PAYMENTS.seen },
    description:
      'Every payment with the money received on it, and those the chart could not place. With no amount, amountWhy ' +
      'says why; question, what one that may not come depends on; out, how one was taken out: none of these is agreed ' +
      'money. One project’s: projects. Those expected or paid in a period: from and to.',
    input: z.object(PLACED),
    run: async (services, ask, caller) => {
      const { plan, filter } = await planFor(services, ask, caller);
      return partsRead({ payments: plan.payments ?? [], unplaced: plan.unplaced ?? [] }, filter);
    },
  }),
  tool({
    ...{ name: 'read_costs', title: 'Read the procurements', hints: READS, need: OF_COSTS.seen, input: COSTS_ASK },
    description:
      'Every procurement: tools, contractors and fees, and the company’s other costs (kind overhead) by their category, ' +
      'with their log. One project’s: projects; a cost of no project is the whole company’s. Those somebody owns: ' +
      'people. Those paid for in a period: from and to.',
    run: async (services, ask, caller) => {
      const { plan, filter } = await planFor(services, ask, caller);
      return partsRead({ costs: plan.costs }, filter);
    },
  }),
];

/** The refresh. */
export const REFRESH: Registering = tool({
  ...{ name: 'refresh_plan', title: 'Pull the tasks again and rebuild the plan', input: REFRESH_ASK },
  description:
    'Reads the task tracker again, as the page’s Refresh does; with none connected there is nothing to read, and the ' +
    'answer is the plan as it is kept. answer: summary says in short when the tasks were ' +
    'read, how many there are, how many were added, changed or removed since the last read, how many problems are ' +
    'left to act on (problemCount) and what could not be read or placed (notes); read_plan then gives what of the plan you ' +
    'need. answer: plan gives the whole plan, which is long. Name the one you want: without it the answer is the ' +
    'plan today, and becomes the summary no sooner than two weeks after the release that brought this choice.',
  hints: { ...ADDS, idempotentHint: true, openWorldHint: true },
  run: refreshed,
});
