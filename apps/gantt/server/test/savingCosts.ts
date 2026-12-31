// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's saves of a cost and the costs of its plan, as Dana is answered them. */
import type { CostAction, GanttCost } from '@vikha/domain';
import { z } from 'zod';
import { COST } from '../src/interface/costBodies.ts';
import { posted, read, toCopy } from './authorizing.ts';
import { fromDana, type DanasClient } from './grantPeople.ts';

/** What the page is answered when Dana saves this cost: the status, and the cost as kept or the refusal. */
export async function costSaved(
  { fetch }: DanasClient,
  cost: object,
  action: CostAction = 'cost.add',
): Promise<[number, Record<string, unknown>]> {
  const change = { action, by: 'dev-1', comment: 'the lease', summary: 'Office rent' };
  const [status, body] = await read(await fetch(fromDana(posted('/api/costs', { cost, change }))));
  const { cost: kept, ...refusal } = z.looseObject({ cost: z.looseObject({}).optional() }).parse(body);
  return [status, kept ?? refusal];
}

/** The status and the words of a refused save of this cost by Dana. */
export async function answeredTo(client: DanasClient, cost: object): Promise<[number, string]> {
  const [status, refusal] = await costSaved(client, cost);
  return [status, z.object({ error: z.string() }).parse(refusal).error];
}

/** The costs of the plan as the page is sent it for Dana. */
export async function costsSentTo({ fetch }: DanasClient): Promise<GanttCost[]> {
  const [, body] = await read(await fetch(fromDana(toCopy('/api/plan'))));
  return z.object({ plan: z.object({ costs: z.array(COST).default([]) }) }).parse(body).plan.costs;
}
