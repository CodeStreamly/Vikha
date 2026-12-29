// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What Dana is sent whose role has some acts alone, on the page and by an agent, over a plan with one record of every kind. */
import type { GanttPlan } from '@vikha/domain';
import { z } from 'zod';
import { read, toCopy } from './authorizing.ts';
import { makeAgreement, makeCardSent } from './cards.ts';
import { makeLogEntry } from './factories.ts';
import { danasPlanClient, fromDana, type DanasClient } from './grantPeople.ts';
import { roleWith, type Tick } from './oneRight.ts';
import { makeDayAway, makeEmptyPlan, makeMilestone, makePlanCost, makePlanPayment } from './planning.ts';
import { callerOf } from './workingAgent.ts';

/** The project, once called otherwise, with Dana and Pat (`pm-1`) on it. */
function makeSite(): GanttPlan['projects'][number] {
  const before = { name: 'Shop', code: null, formerNames: [], step: 0 };
  const log = [{ ...makeLogEntry('project.edit' as const), before }];
  return { id: 'site', name: 'Site', priority: 1, team: ['dev-1', 'pm-1'], log };
}

/** A plan with Pat's task, their hours, card and time off, and a payment and a procurement of the project. */
function makeEveryKind(): GanttPlan {
  const card = { ...makeCardSent(), ...makeAgreement(), log: [] };
  const pat = { id: 'pm-1', name: 'Pat', short: 'P', norm: 40, card, leave: { days: 24 } };
  return makeEmptyPlan({
    projects: [makeSite()],
    items: [makeMilestone({ key: 'LW-1' }), makeMilestone({ key: 'LW-2', type: 'task', assignee: 'pm-1' })],
    worklogs: [{ key: 'LW-2', person: 'pm-1', date: '2026-12-02', hours: 4 }],
    people: [{ id: 'dev-1', name: 'Dana', short: 'D', norm: 40 }, pat],
    timeOff: [makeDayAway({ person: 'pm-1', kind: 'sick' })],
    payments: [makePlanPayment({ project: 'site' })],
    costs: [makePlanCost({ project: 'site' })],
  });
}

/** What an answered plan tells by its records, a part it does not hold told as none. */
const ANSWERED = z.object({
  plan: z.object({
    projects: z.array(z.object({ log: z.unknown().optional() })),
    items: z.array(z.object({ key: z.string(), created: z.string().nullable() })),
    worklogs: z.array(z.object({ person: z.string() })),
    people: z.array(z.object({ id: z.string(), card: z.object({ terms: z.string().optional() }).optional() })),
    timeOff: z.array(z.object({ kind: z.string().optional() })),
    payments: z.array(z.unknown()).default([]),
    costs: z.array(z.unknown()).default([]),
  }),
});

/** Which records of the plan are open in this answer. */
function openIn(answer: unknown): string[] {
  const { plan } = ANSWERED.parse(answer);
  const card = plan.people.find(({ id }) => id === 'pm-1')?.card;
  const open = {
    task: plan.items.some(({ key, created }) => key === 'LW-2' && created !== null),
    payment: plan.payments.length > 0,
    procurement: plan.costs.length > 0,
    card: card !== undefined,
    agreement: card?.terms !== undefined,
    'whose hours': plan.worklogs.some(({ person }) => person === 'pm-1'),
    away: plan.timeOff.length > 0,
    'why away': plan.timeOff.some(({ kind }) => kind !== undefined),
    'former names': plan.projects.some(({ log }) => log !== undefined),
  };
  return Object.entries(open).flatMap(([name, isOpen]) => (isOpen ? [name] : []));
}

/** The people an agent is told of, who `read_plan` leaves without their cards. */
const LISTED = z.object({ people: z.array(z.object({ id: z.string(), card: z.unknown().optional() })) });

/** The paths a page asks beside the plan and the tools an agent reads by, each with what it is asked. */
const ASKED = {
  pages: ['/api/members', '/api/workspace', '/api/rates?date=2026-12-02&currency=EUR&base=USD'],
  tools: [
    ['read_payments', {}],
    ['read_costs', {}],
    ['read_rate', { currency: 'EUR', date: '2026-12-02' }],
  ],
} as const;

/** Dana's client, whose role has these acts alone, over the plan of every kind. */
async function danaOver(ticks: readonly Tick[]): Promise<DanasClient> {
  const dana = await danasPlanClient(makeEveryKind(), {});
  dana.members.held.push(roleWith(ticks));
  return dana;
}

/** Which paths and tools answer Dana's client, each by its name. */
async function answeringTo(dana: DanasClient): Promise<string[]> {
  const names: string[] = [];
  for (const path of ASKED.pages) {
    const { status } = await dana.fetch(fromDana(toCopy(path)));
    if (status === 200) names.push(path.replace(/\?.*/u, ''));
  }
  for (const [name, args] of ASKED.tools) {
    const [isRefused] = await callerOf(dana)(name, args);
    if (!isRefused) names.push(name);
  }
  return names;
}

/** What is open to one whose role has these acts alone: on the page, to an agent, and the paths and tools that answer. */
export async function openTo(
  ticks: readonly Tick[],
): Promise<readonly [page: string, agent: string, answering: string]> {
  const dana = await danaOver(ticks);
  const [, page] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const [, agent] = await callerOf(dana)('read_plan');
  const { people } = LISTED.parse((await callerOf(dana)('read_people'))[1]);
  const plan = { ...z.object({ plan: z.looseObject({}) }).parse(agent).plan, people };
  const lists = [openIn(page), openIn({ plan }), await answeringTo(dana)] as const;
  return [lists[0].join(', '), lists[1].join(', '), lists[2].join(', ')];
}
