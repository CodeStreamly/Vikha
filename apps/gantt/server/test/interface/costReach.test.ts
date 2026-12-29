// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A procurement is recorded only in a project its person may see, from the page and from an AI client alike; one of
 * no project only by a person who sees every project, and one that stands on several is changed only by a person who
 * sees them all.
 *
 * @remarks
 * Dana signs in and allows the Acme Agent (`test/grantPeople.ts`, access token `secret-2`), kept with the money edit
 * right on the project «Elsewhere» only, which the fixtures' plan does not hold.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { callWith, posted, read, readCall } from '../authorizing.ts';
import { makeAgentCost } from '../factories.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeKnown, originTasks, renamingCopy } from '../projects.ts';
import { makeFee, sourcedTasks } from '../support.ts';

/** The fixtures' project Dana is kept away from. */
const WEBSITE = 'acmewebsite';

/** The refusal of a procurement out of the person's projects, alone or among others. */
const OUT_OF_REACH = 'Only a person who sees every project this procurement stands on may save it';

/** Dana's client, Dana kept with the money edit right on another project only. */
function elsewhere(): Promise<DanasClient> {
  const access = { areas: { money: 'edit' as const }, projects: ['elsewhere'] };
  return danasClient('propose', { dana: { role: 'finance', access } });
}

/** What the agent's tool answered: whether it refused, and its text. */
async function called(client: DanasClient, args: Readonly<Record<string, unknown>>): Promise<[boolean, string]> {
  const [, answer] = await readCall(await client.fetch(callWith('secret-2', 'record_cost', args)));
  const { result } = z
    .object({ result: z.object({ isError: z.boolean().optional(), content: z.array(z.object({ text: z.string() })) }) })
    .parse(answer);
  return [result.isError === true, result.content[0]?.text ?? ''];
}

/** The task as another one of its project: under a key of its own, a root of the plan. */
function makeOther(task: SourcedTask): SourcedTask {
  return { ...task, item: { ...task.item, key: 'SH-1', parent: null } };
}

/** The page's save of this procurement, as Dana. */
async function costSaved(client: DanasClient, cost: object, action = 'cost.add'): Promise<[number, unknown]> {
  const change = { action, by: 'dev-1', comment: 'Payments 2026', summary: 'Added 300 USD' };
  return read(await client.fetch(fromDana(posted('/api/costs', { cost, change }))));
}

/** The page's save of a new procurement in this project, as Dana. */
function savedByDana(client: DanasClient, project: string | null): Promise<[number, unknown]> {
  return costSaved(client, makeFee({ project }));
}

test('a person limited to other projects records no procurement in a project they do not see, nor of no project', async () => {
  const client = await elsewhere();
  assert.deepEqual(
    [await savedByDana(client, WEBSITE), await savedByDana(client, null)],
    [
      [403, { error: OUT_OF_REACH }],
      [403, { error: OUT_OF_REACH }],
    ],
  );
});

test('their AI client records no procurement out of their projects either', async () => {
  const client = await elsewhere();
  assert.deepEqual(
    [await called(client, makeAgentCost({ project: WEBSITE })), await called(client, makeAgentCost())],
    [
      [true, OUT_OF_REACH],
      [true, OUT_OF_REACH],
    ],
  );
});

test('a person who sees every project still records a procurement of no project', async () => {
  const client = await danasClient('propose', { dana: { role: 'finance' } });
  const [status] = await savedByDana(client, null);
  assert.equal(status, 200);
});

test('their AI client reads the procurements of their projects, never those of no project or of one they do not see', async () => {
  const client = await danasClient('propose', { dana: { role: 'finance' } });
  await called(client, makeAgentCost({ project: WEBSITE }));
  await called(client, makeAgentCost({ title: 'Fonts' }));
  await client.setDana({ role: 'finance', access: { areas: { money: 'edit' }, projects: [WEBSITE] } });
  const [, text] = await readCall(await client.fetch(callWith('secret-2', 'read_costs', {})));
  const answer = z.object({ result: z.object({ content: z.array(z.object({ text: z.string() })) }) }).parse(text);
  const read = z
    .object({ costs: z.array(z.object({ title: z.string() })) })
    .parse(JSON.parse(answer.result.content[0]?.text ?? '{}'));
  assert.deepEqual(
    read.costs.map((cost) => cost.title),
    [makeAgentCost().title],
  );
});

test('a fee names only payments its person sees: another one is refused as if it were not there', async () => {
  const access = { areas: { money: 'edit' as const }, projects: [WEBSITE] };
  const client = await danasClient('propose', { dana: { role: 'finance', access } });
  const change = { action: 'cost.add', by: 'dev-1', comment: 'Payments 2026', summary: 'Added 300 USD' };
  const fee = makeFee({ project: WEBSITE, payments: ['PL-3'] });
  assert.deepEqual(await read(await client.fetch(fromDana(posted('/api/costs', { cost: fee, change })))), [
    422,
    { error: 'no client payment PL-3 in our database' },
  ]);
});

test('a fee kept for a payment a person does not see is not there for them, and is kept as it was', async () => {
  const client = await danasClient('propose', { dana: { role: 'finance' } });
  const added = await costSaved(client, makeFee({ project: WEBSITE, payments: ['PL-1', 'PL-3'] }));
  const { cost } = z.object({ cost: z.looseObject({}) }).parse(added[1]);
  await client.setDana({ role: 'finance', access: { areas: { money: 'edit' }, projects: [WEBSITE] } });
  const refused = await costSaved(client, { ...cost, amount: 900, payments: ['PL-1'] }, 'cost.edit');
  await client.setDana({ role: 'finance' });
  const again = await costSaved(client, cost, 'cost.edit');
  assert.deepEqual([added[0], refused, again[0]], [200, [404, { error: 'no procurement CO-001 on the chart' }], 200]);
});

test('AC4: an AI client that names a project nobody has is refused, never booked on the whole company', async () => {
  const client = await danasClient('propose', { dana: { role: 'finance' } });
  const [isRefused, text] = await called(client, makeAgentCost({ project: 'Lumen Works' }));
  assert.deepEqual([isRefused, text], [true, 'project Lumen Works is not on the plan']);
});

test('a name an AI client says is looked for among the projects its person sees, another project’s being no answer', async () => {
  const shop = sourcedTasks().map((task) => ({ ...task, project: 'Shop' }));
  const known = [makeKnown({ formerNames: [{ name: 'Shop', until: '2026-11-01' }] })];
  const { plans, costs, tracker } = await renamingCopy(known);
  tracker.tasks = [...originTasks('Acme — Website'), ...shop.slice(0, 1).map(makeOther)];
  const access = { areas: { money: 'edit' as const }, projects: [WEBSITE] };
  const client = await danasClient('propose', { dana: { role: 'finance', access }, swapped: { plan: plans, costs } });
  const [isRefused, text] = await called(client, makeAgentCost({ project: 'shop' }));
  assert.equal(isRefused, false, text);
  assert.partialDeepStrictEqual(JSON.parse(text), { cost: { project: WEBSITE } });
});
