// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent records: money received and a procurement, through the same use cases as the page's forms.
 *
 * @remarks
 * The page asks who enters a change and an agent names the same: `by`, a person of the plan. The summary starts
 * `Agent on behalf of <person>:`, the person who allowed the client, so the history tells the agent's change from the
 * person's and says whose agent it was; `Agent:` alone for the workspace's key and a grant that names nobody. A
 * receipt goes only on a payment that person sees.
 */
import { authorOf } from '../application/author.ts';
import type { CostBilling, CostKind, GanttCost, GanttReceipt } from '@vikha/domain';
import { z } from 'zod';
import { NotFoundError } from '../application/money.ts';
import { REPORTING } from '../domain/recording.ts';
import { projectNamed } from '../domain/projects.ts';
import { isProjectReached, planSeen } from '../domain/seen.ts';
import { viewerIn, type Reach } from './agentReach.ts';
import type { Services } from './services.ts';

/** The words before the summary of every change an agent records: on whose behalf, when a person allowed it. */
export function byAgent(reach: Reach): string {
  return reach.person === null ? 'Agent: ' : `Agent on behalf of ${reach.person.name}: `;
}

/** On whose behalf, and why: what every change an agent records carries. */
export const AUTHOR = {
  by: z
    .string()
    .min(1)
    .max(64)
    .describe(
      "The id (read_people) of the person of the plan on whose behalf the agent acts; kept only for the workspace's agent key, else the person who allowed this client",
    ),
  comment: z.string().min(1).max(2000).describe('Why the change is made, as the history shows it'),
};

/** A receipt to record: on which payment, when, how much, and at what rate when the payment is not in dollars. */
export const RECEIPT = z.object({
  payment: z.string().min(1).max(64),
  date: z.iso.date(),
  amount: z.number().positive(),
  invoice: z.string().min(1).max(200).optional().describe('The id of one of the payment’s invoices (read_payments)'),
  rate: z.number().positive().optional().describe('Dollars per unit; the NBU rate of the day when left out'),
  ...AUTHOR,
});

/** A procurement to record. */
export const COST = z.object({
  kind: z.enum(['tool', 'contractor', 'other', 'fee']),
  title: z.string().min(1).max(200),
  vendor: z.string().max(200),
  project: z
    .string()
    .nullable()
    .describe('The project by its id, its name, its code or a former name; null for the whole company'),
  amount: z.number().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/u),
  billing: z.enum(['month', 'year', 'once']),
  from: z.iso.date(),
  ...AUTHOR,
});

/** What an agent sends to record money received. */
export type AgentReceipt = z.infer<typeof RECEIPT>;

/** What an agent sends to record a procurement. */
export type AgentCost = z.infer<typeof COST>;

/** The receipt as kept: in dollars as sent, else at the rate given or the NBU's of the day. */
async function receiptOf(services: Services, sent: AgentReceipt, currency: string): Promise<GanttReceipt> {
  const invoice = sent.invoice === undefined ? {} : { invoice: sent.invoice };
  const base = { date: sent.date, amount: sent.amount, ...invoice };
  if (currency === REPORTING) return base;
  if (sent.rate !== undefined) return { ...base, rate: sent.rate, rateSource: 'manual' };
  return { ...base, rate: await services.rates.usdPer(sent.date, currency), rateSource: 'nbu' };
}

/** Record money received: the payment's receipts as they are, with this one added. */
export async function recordReceipt(services: Services, sent: AgentReceipt, reach: Reach): Promise<unknown> {
  const seen = planSeen((await services.plan.last()).plan, await viewerIn(services, reach));
  const payment = (seen.payments ?? []).find((p) => p.id === sent.payment);
  if (payment === undefined) throw new NotFoundError(sent.payment);
  const receipt = await receiptOf(services, sent, payment.currency);
  const summary = `${byAgent(reach)}received ${String(sent.amount)} ${payment.currency} on ${sent.date}`;
  const by = await authorOf(services.workspace, reach.person?.email ?? null, sent.by);
  const change = { action: 'receipt.add' as const, by, comment: sent.comment, summary };
  const opened = { id: sent.payment, seen: payment.log?.length ?? 0, projects: reach.access.projects };
  return { payment: await services.money.save(opened, [...payment.received, receipt], change) };
}

/** The id of the project an agent names, among those its person sees; as it was sent when it is none of them. */
export async function projectSaid(services: Services, said: string | null, reach: Reach): Promise<string | null> {
  if (said === null) return null;
  const { projects } = (await services.plan.last()).plan;
  return (
    projectNamed(
      projects.filter(({ id }) => isProjectReached(reach.access.projects, id)),
      said,
    ) ?? said
  );
}

/** Record a new procurement. */
export async function recordCost(services: Services, sent: AgentCost, reach: Reach): Promise<unknown> {
  const kind: CostKind = sent.kind;
  const billing: CostBilling = sent.billing;
  const project = await projectSaid(services, sent.project, reach);
  const cost: GanttCost = {
    ...{ id: null, kind, title: sent.title, vendor: sent.vendor, project },
    ...{ amount: sent.amount, currency: sent.currency, billing, from: sent.from },
    ...{ to: null, seats: null, owner: null, note: '', log: [] },
  };
  const change = {
    action: 'cost.add' as const,
    by: await authorOf(services.workspace, reach.person?.email ?? null, sent.by),
    comment: sent.comment,
    summary: `${byAgent(reach)}added ${sent.title}`,
  };
  return { cost: await services.costs.save(cost, change, reach.access.projects) };
}
