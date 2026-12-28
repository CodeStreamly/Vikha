// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools that decide about the problems: kept on its person's behalf with a reason, after which the agent is
 * told only of what is left to act on, and refused where the page would refuse the person.
 *
 * @remarks
 * The agent holds the workspace's key, so it decides with the owner's rights over the fixtures' plan.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app, CALLED, result, tool, type Fetch } from '../agent.ts';
import { MemoryDecisions } from '../decisions.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What `read_plan` and `refresh_plan` tell of the problems and the decisions. */
const PLAN = z.object({
  problems: z.array(z.object({ id: z.string(), rule: z.string(), project: z.string().nullable().optional() })),
  plan: z.object({
    checks: z.array(z.object({ rule: z.string(), project: z.string().nullable(), on: z.boolean(), by: z.string() })),
    dismissed: z.array(z.object({ id: z.string(), returned: z.boolean() })),
    items: z.array(z.object({ key: z.string(), type: z.string() })),
    marks: z.record(z.string(), z.record(z.string(), z.boolean())),
  }),
});

/** On whose behalf, and why. */
const WHY = { by: 'dev-1', comment: 'agreed with the client' };

/** The plan as the agent reads it, or as a refresh answers with it. */
async function planned(fetch: Fetch, by = 'read_plan'): Promise<z.infer<typeof PLAN>> {
  return PLAN.parse(JSON.parse(await tool(fetch, by)));
}

/** The first problem of the fixtures' plan. */
async function firstProblem(fetch: Fetch): Promise<z.infer<typeof PLAN>['problems'][number]> {
  const [first] = (await planned(fetch)).problems;
  assert.ok(first !== undefined);
  return first;
}

test('AC5: a check an agent switches off for the workspace lists none of its problems, and says who did it', async () => {
  const fetch = await app();
  const { rule } = await firstProblem(fetch);
  await tool(fetch, 'switch_check', { rule, project: null, to: 'off', ...WHY });
  const { problems, plan } = await planned(fetch);
  assert.deepEqual(
    [problems.filter((one) => one.rule === rule), plan.checks],
    [[], [{ rule, project: null, on: false, by: 'dev-1' }]],
  );
  await tool(fetch, 'switch_check', { rule, project: null, to: 'on', ...WHY });
  assert.ok((await planned(fetch)).problems.some((one) => one.rule === rule));
});

test('AC6: a problem an agent says is not one leaves the list, and comes back when it says so', async () => {
  const fetch = await app();
  const { id } = await firstProblem(fetch);
  const listed = async (): Promise<boolean> => (await planned(fetch)).problems.some((one) => one.id === id);
  await tool(fetch, 'dismiss_problem', { problem: id, ...WHY });
  const isGone = !(await listed());
  await tool(fetch, 'dismiss_problem', { problem: id, isProblem: true, ...WHY });
  const { dismissed } = (await planned(fetch)).plan;
  assert.deepEqual(
    [isGone, await listed(), dismissed.map((one) => [one.id, one.returned])],
    [
      true,
      true,
      [
        [id, false],
        [id, true],
      ],
    ],
  );
});

test('AC6: a refresh answers with the problems left to act on too, and counts only them', async () => {
  const { plan, decisions } = await services(folder(), new KeptReports());
  const fetch = await app(undefined, { decisions, plan: Object.assign(plan, { refresh: () => plan.last() }) });
  const { id } = await firstProblem(fetch);
  await tool(fetch, 'dismiss_problem', { problem: id, ...WHY });
  const { problems } = await planned(fetch, 'refresh_plan');
  const short: unknown = JSON.parse(await tool(fetch, 'refresh_plan', { answer: 'summary' }));
  const { problemCount } = z.object({ problemCount: z.number() }).parse(short);
  assert.deepEqual([problems.some((one) => one.id === id), problemCount], [false, problems.length]);
});

test('AC2: a milestone an agent marks as living without a date is marked in the plan', async () => {
  const fetch = await app();
  const key = (await planned(fetch)).plan.items.find(({ type }) => type === 'epic')?.key ?? '';
  const answer: unknown = JSON.parse(await tool(fetch, 'mark_task', { task: key, mark: 'noDate', ...WHY }));
  assert.deepEqual(
    [answer, (await planned(fetch)).plan.marks],
    [{ mark: { key, mark: 'noDate', on: true } }, { [key]: { noDate: true } }],
  );
});

test('AC2: a mark an agent sets and takes off again is told as each in the history', async () => {
  const decisions = new MemoryDecisions();
  const fetch = await app(undefined, { decisions });
  const marked = { task: 'AC-1', mark: 'noDate', ...WHY };
  await tool(fetch, 'mark_task', marked);
  const answer: unknown = JSON.parse(await tool(fetch, 'mark_task', { ...marked, on: false }));
  assert.deepEqual(
    [answer, decisions.told.map(({ entry }) => entry.summary)],
    [
      { mark: { key: 'AC-1', mark: 'noDate', on: false } },
      ['Agent: AC-1 marked noDate', 'Agent: AC-1 no longer marked noDate'],
    ],
  );
});

test('each switch and each word about a problem is told in the history as the agent’s', async () => {
  const { plan, decisions } = await services(folder(), new KeptReports());
  assert.ok(decisions instanceof MemoryDecisions);
  const fetch = await app(undefined, { decisions, plan });
  const { id, rule } = await firstProblem(fetch);
  await tool(fetch, 'switch_check', { rule, project: null, to: 'keep', ...WHY });
  await tool(fetch, 'dismiss_problem', { problem: id, ...WHY });
  await tool(fetch, 'dismiss_problem', { problem: id, isProblem: true, ...WHY });
  assert.deepEqual(
    decisions.told.map(({ entry }) => entry.summary),
    [`Agent: check ${rule} keep`, `Agent: ${id} is not a problem`, `Agent: ${id} is a problem after all`],
  );
});

test('a decision about what is not there, or by nobody of the plan, comes back as a readable error', async () => {
  const fetch = await app();
  const refused = async (name: string, args: object): Promise<unknown> => {
    const called = await result(fetch, 'tools/call', { name, arguments: { ...WHY, ...args } });
    const { isError, content } = CALLED.extend({ isError: z.boolean() }).parse(called);
    return [isError, content[0]?.text];
  };
  assert.deepEqual(
    [
      await refused('dismiss_problem', { problem: 'overdue:NO-1' }),
      await refused('mark_task', { task: 'NO-1', mark: 'shared' }),
      await refused('switch_check', { rule: 'overdue', project: null, to: 'off', by: 'nobody' }),
    ],
    [
      [true, 'Nothing called «overdue:NO-1» is there, or it may not be seen'],
      [true, 'Nothing called «NO-1» is there, or it may not be seen'],
      [true, 'who enters it is not a person of the plan'],
    ],
  );
});
