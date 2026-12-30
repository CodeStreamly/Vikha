// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team over MCP: an agent records money under the ids `read_people` gives, and one acting for a person reads no
 * more of the team than that person may.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app, CALLED, result, tool } from '../agent.ts';
import { callWith, readCall } from '../authorizing.ts';
import { makeAgentCost, makeAgentReceipt, makeEmail } from '../factories.ts';
import { danasClient, type DanasClient } from '../grantPeople.ts';

/** The team as `read_people` answers it: each person's fields as they come. */
const PEOPLE = z.object({ people: z.array(z.looseObject({ id: z.string() })) });

/** Who the last change of a payment or a procurement was recorded by. */
const LOGGED = z.object({ log: z.array(z.object({ by: z.string() })) });

/** What Dana's client is answered when it reads the team. */
async function readByClient(client: DanasClient): Promise<string> {
  const [, answer] = await readCall(await client.fetch(callWith('secret-2', 'read_people', {})));
  const { result: called } = z.object({ result: CALLED }).parse(answer);
  return called.content[0]?.text ?? '';
}

test('the ids an agent reads are the ones a receipt and a procurement are recorded under', async () => {
  const fetch = await app();
  const { people } = PEOPLE.parse(JSON.parse(await tool(fetch, 'read_people')));
  const by = people.find((person) => person['name'] === 'Pat Manager')?.id ?? '';
  const receipt: unknown = JSON.parse(await tool(fetch, 'record_receipt', makeAgentReceipt({ by })));
  const cost: unknown = JSON.parse(await tool(fetch, 'record_cost', makeAgentCost({ by })));
  assert.deepEqual(
    [
      by,
      z.object({ payment: LOGGED }).parse(receipt).payment.log.at(-1)?.by,
      z.object({ cost: LOGGED }).parse(cost).cost.log.at(-1)?.by,
    ],
    ['pm-1', 'pm-1', 'pm-1'],
  );
});

test("a member's client reads Dana's own email and days away, whatever areas she has", async () => {
  const [member, chartOnly] = [
    await danasClient('read'),
    await danasClient('read', { dana: { access: { areas: { people: 'none', timeOff: 'none' } } } }),
  ];
  const [whole, narrowed] = [await readByClient(member), await readByClient(chartOnly)].map(
    (text) => PEOPLE.parse(JSON.parse(text)).people[0],
  );
  const timeOff = [{ from: '2026-12-24', to: '2026-12-26', hours: null, note: 'Day off' }];
  const own = { ...{ id: 'dev-1', name: 'Dana Developer', weekHours: 30 }, timeOff, email: makeEmail() };
  assert.deepEqual([whole, narrowed], [own, own]);
});

test('the team is read with the people area alone; without it and the chart, a colleague by name and hours a week', async () => {
  const [peopleOnly, neither] = [
    await danasClient('read', { dana: { access: { areas: { chart: 'none' } } } }),
    await danasClient('read', { dana: { access: { areas: { chart: 'none', people: 'none' } } } }),
  ];
  const [team, named] = [await readByClient(peopleOnly), await readByClient(neither)].map(
    (text) => PEOPLE.parse(JSON.parse(text)).people,
  );
  assert.deepEqual(
    [team?.map(({ id }) => id), named?.[1]],
    [['dev-1', 'pm-1'], { id: 'pm-1', name: 'Pat Manager', weekHours: 40, timeOff: [] }],
  );
});

test('a client is told that the hours a month, where given, are the norm in place of the weekly ones', async () => {
  const listed = z.object({ tools: z.array(z.object({ name: z.string(), description: z.string() })) });
  const { tools } = listed.parse(await result(await app(), 'tools/list'));
  assert.match(
    tools.find(({ name }) => name === 'read_people')?.description ?? '',
    /\. monthHours, where given, are set in Settings and are the norm in place of the weekly hours\. Weeks say /,
  );
});
