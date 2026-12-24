// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Invoice tasks in what a person is answered, on the page and through their AI client: in no answer without the money
 * area, in the plan with it.
 *
 * @remarks
 * Dana (`dev-1`) signs in and allows the Acme Agent (`test/grantPeople.ts`). Lee (`dev-9`) is not on the team: only the
 * invoice task of `makeInvoicedPlan` names them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasPlanClient, fromDana, toldBy, type DanasClient } from '../grantPeople.ts';
import { makeInvoicedPlan } from '../planning.ts';

/** What is asked: the plan as each surface gives it, a refresh in short, the team, and a filter by day. */
const ASKED = ['opened', 'refreshed', 'read_plan', 'refresh_plan', 'summary', 'read_people', 'by_day'] as const;

/** Every answer Dana gets that is made from the plan, as text, in the order of {@link ASKED}. */
async function answersTo(client: DanasClient): Promise<string[]> {
  const [, opened] = await read(await client.fetch(fromDana(toCopy('/api/plan'))));
  const [, refreshed] = await read(await client.fetch(fromDana(posted('/api/refresh', {}))));
  return [
    ...[JSON.stringify(opened), JSON.stringify(refreshed)],
    ...[await toldBy(client, 'read_plan'), await toldBy(client, 'refresh_plan')],
    await toldBy(client, 'refresh_plan', { answer: 'summary' }),
    ...[
      await toldBy(client, 'read_people'),
      await toldBy(client, 'read_plan', { from: '2026-12-01', to: '2026-12-01' }),
    ],
  ];
}

/** Which of the answers name the invoice task, the invoice milestone, or Lee. */
function naming(answers: readonly string[]): string[] {
  return ASKED.filter((_, at) => /AC-7|AC-8|dev-9/u.test(answers[at] ?? ''));
}

test('a member without the money area is answered no invoice task, nor whom only one names', async () => {
  const answers = await answersTo(await danasPlanClient(makeInvoicedPlan(), { role: 'member' }));
  assert.deepEqual([naming(answers), answers.length, answers.includes('')], [[], ASKED.length, false]);
});

test('one with the money area is answered them wherever tasks and people are named', async () => {
  const answers = await answersTo(await danasPlanClient(makeInvoicedPlan(), { role: 'finance' }));
  assert.deepEqual(naming(answers), ['opened', 'refreshed', 'read_plan', 'refresh_plan', 'read_people', 'by_day']);
});

test('a refresh in short and a filter count the tasks without the invoice ones for one without the money area', async () => {
  const client = await danasPlanClient(makeInvoicedPlan(), { role: 'member' });
  const summary: unknown = JSON.parse(await toldBy(client, 'refresh_plan', { answer: 'summary' }));
  const filtered: unknown = JSON.parse(await toldBy(client, 'read_plan', { task: 'AC-7' }));
  const { filter } = z.object({ filter: z.object({ leftOut: z.unknown(), unknown: z.unknown() }) }).parse(filtered);
  assert.deepEqual(
    [z.object({ items: z.number() }).parse(summary).items, filter],
    [2, { leftOut: { items: 2, problems: 2 }, unknown: ['No task «AC-7» among those that may be seen'] }],
  );
});
