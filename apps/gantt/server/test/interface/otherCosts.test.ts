// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The company's other costs over HTTP: kept under their category, deleted and put back, and refused in plain words.
 *
 * @remarks
 * Dana works in finance over the fixtures' plan (`test/grantPeople.ts`), where nothing is bought yet.
 */
import assert from 'node:assert/strict';
import type { GanttCost } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { posted } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeRent } from '../otherCosts.ts';
import { answeredTo, costSaved, costsSentTo } from '../savingCosts.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** Dana's client, Dana working in finance on every project. */
function inFinance(): Promise<DanasClient> {
  return danasClient('propose', { dana: { role: 'finance' } });
}

/** What a cost is listed by: its id, its category, how it is paid and its days. */
function listed({ id, category, billing, from, to }: GanttCost): unknown[] {
  return [id, category, billing, from, to];
}

test('AC4: other costs, one-off or recurring, are in the plan under their category, with their days', async () => {
  const client = await inFinance();
  await costSaved(client, makeRent({ to: '2026-12-31' }));
  await costSaved(client, makeRent({ category: 'taxes', billing: 'year', title: 'Property tax' }));
  await costSaved(client, makeRent({ category: 'legal', billing: 'once', title: 'Contract review' }));
  assert.deepEqual((await costsSentTo(client)).map(listed), [
    ['CO-001', 'rent', 'month', '2026-01-01', '2026-12-31'],
    ['CO-002', 'taxes', 'year', '2026-01-01', null],
    ['CO-003', 'legal', 'once', '2026-01-01', null],
  ]);
});

test('AC4: another cost moves to another category, and one that loses it is refused and stays as it was', async () => {
  const client = await inFinance();
  const [, rent] = await costSaved(client, makeRent());
  const [, moved] = await costSaved(client, { ...rent, category: 'office' }, 'cost.edit');
  const refused = await costSaved(client, { ...moved, category: undefined }, 'cost.edit');
  const [kept] = await costsSentTo(client);
  assert.deepEqual(
    [refused, kept?.category],
    [[422, { error: 'say its category, one of: rent, bank, accounting, legal, taxes, office, other' }], 'office'],
  );
});

test('AC6: another cost that was deleted is put back under its category, with its history', async () => {
  const client = await inFinance();
  const [, rent] = await costSaved(client, makeRent());
  await costSaved(client, rent, 'cost.delete');
  const without = await costsSentTo(client);
  const [status] = await costSaved(client, rent, 'cost.restore');
  const [back] = await costsSentTo(client);
  assert.deepEqual(
    [without, status, back?.kind, back?.category, back?.log.map(({ action }) => action)],
    [[], 200, 'overhead', 'rent', ['cost.add', 'cost.delete', 'cost.restore']],
  );
});

test.each([
  ['kind', 'subscription', /^this kind of cost is not kept: it is a tool, a contractor, another purchase, a fee or /u],
  ['category', 'parking', /^say its category, one of: rent, bank, accounting, legal, taxes, office, other$/u],
  ['billing', 'week', /^say how it is paid: once, every month or every year$/u],
  ['amount', null, /^the amount is 0 or more$/u],
  ['seats', 1.5, /^seats: a whole number, 1 or more$/u],
  ['rate', 'one', /^the rate must be above zero$/u],
  ['from', null, /^from: a day as YYYY-MM-DD is needed$/u],
  ['to', 5, /^to: a day as YYYY-MM-DD is needed$/u],
  ['title', 5, /^Vikha could not read this cost: reload the page and record it again$/u],
])('AC4: a cost whose %s is not one the server keeps is refused in plain words', async (field, value, words) => {
  const [status, error] = await answeredTo(await inFinance(), { ...makeRent(), [field]: value });
  assert.equal(status, 400);
  assert.match(error, words);
});

test('AC4: a save that holds no cost, or no JSON, is refused in plain words', async () => {
  const client = await inFinance();
  const broken = new Request(posted('/api/costs', {}), { body: '{"cost"' });
  const answers = [await client.fetch(fromDana(posted('/api/costs', {}))), await client.fetch(fromDana(broken))];
  const told = await Promise.all(answers.map(async (answer) => [answer.status, await answer.json()]));
  const refused = [400, { error: 'Vikha could not read this cost: reload the page and record it again' }];
  assert.deepEqual(told, [refused, refused]);
});

test('AC4: a cost the server fails to read from its store is a failure of the server, never told as a bad save', async () => {
  const { plan, costs } = await services(folder(), new KeptReports());
  const failing = Object.assign(costs, { save: () => z.object({ kind: z.literal('tool') }).parseAsync({}) });
  const client = await danasClient('propose', { dana: { role: 'finance' }, swapped: { plan, costs: failing } });
  const [status, error] = await answeredTo(client, makeRent());
  assert.equal(status, 500);
  assert.doesNotMatch(error, /expected|kind|chart sends/iu);
});
