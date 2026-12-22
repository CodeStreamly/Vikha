// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money is recorded only on a payment of a project its person sees, and the plan's notes about payments reach only
 * one who sees every payment, from the page and from an AI client alike.
 *
 * @remarks
 * Dana signs in and allows the Acme Agent (`test/grantPeople.ts`, access token `secret-2`).
 */
import assert from 'node:assert/strict';
import type { MemberAccess, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { callWith, posted, read, readCall, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { paymentsService, receiptChange } from '../moneyServices.ts';
import { loadedPayments } from '../support.ts';

/** Dana's client over a plan that can be pulled, Dana kept with this access. */
async function limited(access: MemberAccess, role: WorkspaceMember['role'] = 'finance'): Promise<DanasClient> {
  const [money, plan] = paymentsService(await loadedPayments());
  return danasClient('propose', { dana: { role, access }, swapped: { money, plan } });
}

/** The money edit right on these projects. */
function moneyOn(projects: readonly string[]): MemberAccess {
  return { areas: { money: 'edit' }, projects };
}

/** The page's delete of every receipt of the first payment, the website's, as Dana. */
async function deletedByDana(client: DanasClient): Promise<[number, unknown]> {
  const body = { payment: { received: [] }, change: receiptChange('receipt.delete'), seen: 0 };
  return read(await client.fetch(fromDana(posted('/api/payments/PL-1', body))));
}

/** Whether the notes of this answer say anything of payments. */
function tellsOfPayments(answer: unknown): boolean {
  return z
    .object({ notes: z.array(z.string()) })
    .parse(answer)
    .notes.some((note) => note.startsWith('Payments: '));
}

/** Whether Dana is told of payments by the plan opened, the plan refreshed, and the agent's plan. */
async function told(client: DanasClient): Promise<boolean[]> {
  const [, opened] = await read(await client.fetch(fromDana(toCopy('/api/plan'))));
  const [, refreshed] = await read(await client.fetch(fromDana(posted('/api/refresh', {}))));
  const [, called] = await readCall(await client.fetch(callWith('secret-2', 'read_plan', {})));
  const { result } = z.object({ result: z.object({ content: z.array(z.object({ text: z.string() })) }) }).parse(called);
  return [opened, refreshed, JSON.parse(result.content[0]?.text ?? '{}')].map(tellsOfPayments);
}

test('a payment of a project its person does not see is not found, and one of their project is kept', async () => {
  const [elsewhere, website] = [await limited(moneyOn(['elsewhere'])), await limited(moneyOn(['acmewebsite']))];
  const [status] = await deletedByDana(website);
  assert.deepEqual([await deletedByDana(elsewhere), status], [[404, { error: 'no payment PL-1 on the chart' }], 200]);
});

test('the notes about payments reach only one who sees the money of every project', async () => {
  const noMoney = await limited({ areas: { money: 'none' } }, 'manager');
  assert.deepEqual(
    [await told(noMoney), await told(await limited(moneyOn(['acmewebsite']))), await told(await limited({}))],
    [
      [false, false, false],
      [false, false, false],
      [true, true, true],
    ],
  );
});
