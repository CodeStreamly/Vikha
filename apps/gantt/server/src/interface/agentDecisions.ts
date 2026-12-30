// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools that decide about the problems, through the same use cases as the page: a check switched off, a
 * problem that is not one, and what is said of a task so that a check leaves it alone.
 *
 * @remarks
 * An agent always says why, also where the page asks no reason, and its summary names on whose behalf it decided
 * (`agentRecords.ts`). What the person may decide about is judged on the plan as they see it (`application/decisions.ts`).
 */
import { ITEM_MARKS, PROBLEM_RULES, type Change, type CheckAction } from '@vikha/domain';
import { z } from 'zod';
import { authorOf } from '../application/author.ts';
import { decideCheck, decideProblem, decidingSources, markItem } from '../application/decisions.ts';
import { OF_TASKS } from '../domain/needs.ts';
import type { Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { askerOf } from './agentReach.ts';
import { AUTHOR, byAgent, projectSaid } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import type { Services } from './services.ts';

/** What is done to a check, by the word an agent sends. */
const SWITCHES = { off: 'check.off', on: 'check.on', keep: 'check.keep' } as const satisfies Record<
  string,
  CheckAction
>;

/** The id or the key of what is decided about, up to this many characters. */
const named = (longest: number, meaning: string): z.ZodString => z.string().min(1).max(longest).describe(meaning);

/** A choice of two, one of them taken when none is named. */
const either = (unnamed: boolean, meaning: string): z.ZodDefault<z.ZodBoolean> =>
  z.boolean().default(unnamed).describe(meaning);

/** A check to switch. */
const CHECK = z.object({
  rule: z.enum(PROBLEM_RULES).describe('The check, by the rule of its problems'),
  project: z
    .string()
    .max(200)
    .nullable()
    .describe('The project by its id, its name, its code or a former name; null for the whole workspace'),
  to: z
    .enum(['off', 'on', 'keep'])
    .describe('off: its problems are listed no more; on: listed again; keep: it stays on and is not proposed again'),
  ...AUTHOR,
});

/** A problem to take off the list, or to bring back. */
const PROBLEM = z.object({
  problem: named(300, 'The id of the problem, as read_plan gives it'),
  isProblem: either(false, 'false: it is not one, take it off the list; true: it is one after all'),
  ...AUTHOR,
});

/** A mark to set on a task or to take off. */
const MARK = z.object({
  task: named(200, 'The key of the task or the milestone'),
  mark: z
    .enum(ITEM_MARKS)
    .describe('noDate: a milestone that lives without a due date; shared: a task the whole team logs hours on'),
  on: either(true, 'true: set the mark; false: take it off'),
  ...AUTHOR,
});

/** Who decides and the change as it is recorded: by the caller's person, its summary saying an agent made it. */
async function asked<A extends string>(
  services: Services,
  caller: Caller,
  { action, by, comment, said }: { readonly action: A; readonly by: string; readonly comment: string; said: string },
): Promise<{ asker: ReturnType<typeof askerOf>; change: Change<A> }> {
  const author = await authorOf(services.workspace, caller.person?.email ?? null, by);
  return { asker: askerOf(caller), change: { action, by: author, comment, summary: `${byAgent(caller)}${said}` } };
}

/** The tools that decide about the problems. */
export const DECISIONS: readonly Registering[] = [
  tool({
    ...{ name: 'switch_check', title: 'Switch a check of the problems off or on', hints: ADDS },
    description:
      'For one project or the whole workspace, as «Checks» on the page does: what a check that is off finds is not ' +
      'listed for anybody. Only for one who edits what the check is about, the chart or the money; for the whole ' +
      'workspace, one who edits its settings too and sees every project. The plan’s checks hold every decision, by ' +
      'whom, when and why.',
    input: CHECK,
    run: async (services, { rule, project, to, by, comment }, caller) => {
      const said = `check ${rule} ${to}`;
      const about = { rule, project: await projectSaid(services, project, caller) };
      const who = await asked(services, caller, { action: SWITCHES[to], by, comment, said });
      return { check: await decideCheck(decidingSources(services), about, who) };
    },
  }),
  tool({
    ...{ name: 'dismiss_problem', title: 'Say that a problem is not one', hints: ADDS, input: PROBLEM },
    description:
      'Takes one problem off the list for everybody, with the reason, as «Not a problem» on the page does; it comes ' +
      'back by itself once what it rests on changes (a date, an amount, a person). isProblem: true brings it back at ' +
      'once. A problem of no project, as a person’s week over the norm, is decided about only by one who sees every ' +
      'project. The plan’s dismissed hold every such decision, by whom, when and why.',
    run: async (services, { problem: id, isProblem, by, comment }, caller) => {
      const action = isProblem ? ('problem.return' as const) : ('problem.dismiss' as const);
      const said = `${id} ${isProblem ? 'is a problem after all' : 'is not a problem'}`;
      const who = await asked(services, caller, { action, by, comment, said });
      return { problem: await decideProblem(decidingSources(services), { id }, who) };
    },
  }),
  tool({
    ...{ name: 'mark_task', title: 'Mark a task so that a check leaves it alone' },
    ...{ hints: ADDS, need: OF_TASKS.changed, input: MARK },
    description:
      'Keeps in Vikha, never in the tracker, that a milestone lives without a due date or that a task is shared by ' +
      'the team; the plan’s marks hold what is set now, by the task’s key.',
    run: async (services, { task: key, mark, on, by, comment }, caller) => {
      const said = `${key} ${on ? 'marked' : 'no longer marked'} ${mark}`;
      const who = await asked(services, caller, { action: 'item.mark', by, comment, said });
      return { mark: await markItem(decidingSources(services), { key, mark, on }, who) };
    },
  }),
];
