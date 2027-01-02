// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What is told of the lists the tasks stand in goes by the place its person holds once the plan has come for the answer:
 * how many tasks have an entry, which they are, and what a project works with (`test/waitingSaves.ts`).
 *
 * @remarks
 * «Harbor» works with priorities of its own, and its one task with a priority is the only one that has any.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { BY_ITSELF } from '../../src/application/author.ts';
import type { Services } from '../../src/interface/services.ts';
import { plannedWorks, type Prepared } from '../changingWorks.ts';
import type { DanaServed, Work } from '../oneRight.ts';
import { makeChoice } from '../priorities.ts';
import { givenWork, rankingWorks } from '../rankingWorks.ts';
import { makeSigned } from '../taskingAgent.ts';
import { answeredBehind, askedByAgent, askedOnPage, outcomes, type Meanwhile } from '../waitingSaves.ts';
import { makeMoving } from '../work.ts';
import { callerOf } from '../workingAgent.ts';

/** Dana is left the website's project alone. */
const elsewhere: Meanwhile = ({ setDana }) => setDana({ role: 'manager', access: { projects: ['acmewebsite'] } });

/** Dana is a client from then on. */
const client: Meanwhile = ({ setDana }) => setDana({ role: 'client' });

/** Nothing happens. */
const nothing: Meanwhile = () => undefined;

/** The changes of the lists, each answered to an agent with the lists after it. */
const LISTED = [...plannedWorks(), ...rankingWorks()].filter(
  ([name]) => !['a project', 'a task', 'a link', 'the day'].some((start) => name.startsWith(start)),
);

/** What an agent is told of the lists. */
const LISTS = z.object({
  priorities: z.array(z.object({ tasks: z.number() })).default([]),
  projects: z.array(z.object({ id: z.string() })).default([]),
});

/** «Harbor» given priorities of its own, those the workspace has. */
async function chosen({ plan, work }: Services): Promise<void> {
  const choices = new Map([['harbor', makeChoice({ ids: ['high', 'normal', 'low'] })]]);
  const why = { by: 'dev-1', comment: '', moving: makeMoving() };
  const choose = () =>
    work.rank(({ work: lists }) => ({ work: { ...lists, choices }, gets: () => null, summary: 'chosen' }), why);
  await plan.rebuiltAfter(choose, BY_ITSELF.heldStill);
}

/** What an agent is told of the lists by this tool: what there is, the tasks with a priority, the projects that chose theirs. */
async function listsTold(dana: DanaServed, [name, args]: Work['tool']): Promise<string> {
  const [, said] = await callerOf(dana)(name, { ...args, ...makeSigned(name) });
  const { priorities, projects } = LISTS.parse(said);
  const tasks = priorities.reduce((sum, one) => sum + one.tasks, 0);
  const parts = Object.keys(z.record(z.string(), z.unknown()).parse(said));
  return JSON.stringify([parts, tasks, projects.map(({ id }) => id)]);
}

/** What an agent is told after this change of the lists, and whether it is kept, this happening right behind its save. */
function toldAfter({ tool, before }: Prepared, meanwhile: Meanwhile): ReturnType<typeof answeredBehind> {
  const prepared = async (kept: Services): Promise<void> => {
    await before?.(kept);
    await chosen(kept);
  };
  return answeredBehind({ before: prepared, ask: (dana) => listsTold(dana, tool) }, meanwhile);
}

/** All that is told of the lists to one who is no client. */
const WHOLE = ['statuses', 'types', 'priorities', 'priority', 'projects'];

test.each(LISTED)('AC3: after %s, the tasks and projects its person sees no more are not told of', async (_, work) => {
  assert.deepEqual(await toldAfter(work, elsewhere), [JSON.stringify([WHOLE, 0, []]), true]);
});

test.each(LISTED)('AC3: after %s, one who is a client by then is told of no priority', async (_, work) => {
  assert.deepEqual(await toldAfter(work, client), [JSON.stringify([['statuses', 'types'], 0, []]), true]);
});

test.each(LISTED)('AC4: after %s, all is told that its person sees still', async (_, work) => {
  assert.deepEqual(await toldAfter(work, nothing), [JSON.stringify([WHOLE, 1, ['harbor']]), true]);
});

test('AC3: a project given its priorities, seen no more by its person right after, is told as one there is none of', async () => {
  assert.deepEqual(
    [
      await answeredBehind(askedOnPage(givenWork()), elsewhere),
      await answeredBehind(askedByAgent(givenWork()), elsewhere),
    ],
    [
      [[404, 'no project harbor on the chart'], true],
      ['Nothing called «harbor» is there, or it may not be seen', true],
    ],
  );
});

/** What comes of reading which tasks have the priority `normal`, of all projects or of this one: how many, or the refusal. */
function havingRead(meanwhile: Meanwhile, project?: string): ReturnType<typeof outcomes> {
  const asked = { list: 'priorities', entry: 'normal', ...(project !== undefined && { project }) };
  const ask = async (dana: DanaServed): Promise<string> => {
    const [isRefused, said] = await callerOf(dana)('read_tasks_having', asked);
    return isRefused ? String(said) : JSON.stringify(z.object({ tasks: z.number() }).parse(said));
  };
  return outcomes({ ask }, meanwhile);
}

test('AC3: the tasks that have a priority are those its reader sees once the plan has come', async () => {
  const told = [await havingRead(elsewhere), await havingRead(elsewhere, 'Harbor')];
  const gone = 'Nothing called «Harbor» is there, or it may not be seen';
  assert.deepEqual(told, [[['{"tasks":0}', false]], [[gone, false]]]);
});

test('AC3: the tasks that have a priority are told to nobody who may not remove it once the plan has come', async () => {
  const barred = 'The person who allowed this client may not edit the statuses, types and priorities of this workspace';
  assert.deepEqual(
    [await havingRead(client), await havingRead(client, 'Harbor')],
    [[[barred, false]], [[barred, false]]],
  );
});

test('AC4: the tasks that have a priority are told when nothing changed meanwhile', async () => {
  const told = [await havingRead(nothing), await havingRead(nothing, 'Harbor')];
  assert.deepEqual(told, [[['{"tasks":1}', false]], [['{"tasks":1}', false]]]);
});
