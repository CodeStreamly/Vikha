// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the procurements, the referral fees and the company's other costs: recorded, changed, removed and
 * brought back, by the use case and the rules of the page's window.
 *
 * @security every save - only on a procurement the person the agent acts for sees, every project it stands on theirs
 */
import { COST_CATEGORIES, COST_KINDS, type CostAction, type GanttCost } from '@vikha/domain';
import { z } from 'zod';
import type { CostsService } from '../application/costs.ts';
import { OF_COSTS, type Need } from '../domain/needs.ts';
import { RefusedError, without } from '../domain/recording.ts';
import { planSeen } from '../domain/seen.ts';
import type { Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { viewerIn } from './agentReach.ts';
import { AUTHOR, filedIn, signed, type Signing } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import type { Services } from './services.ts';

/** What a procurement says, each field with its words. */
const SAYS = {
  kind: z
    .enum(COST_KINDS)
    .describe('tool, contractor or other: a procurement; fee: paid once; overhead: another cost of the company'),
  category: z.enum(COST_CATEGORIES).describe('Only for an overhead, which cannot do without it: what it is for'),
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
  to: z.iso.date().nullable().describe('The last day it is paid for; null: no end known'),
  seats: z.number().int().nullable().describe('How many seats; null: not by the seat'),
  owner: z.string().nullable().describe('Who answers for it, by id (read_people); null: nobody'),
  note: z.string().max(2000),
  payments: z.array(z.string()).describe('Only for a fee: the client payments it is paid for, by id (read_payments)'),
  rate: z.number().positive().describe('Dollars per unit, for another currency; left out: the planning rate'),
};

/** A procurement to record. */
export const COST = z.object({
  ...SAYS,
  category: SAYS.category.exactOptional(),
  to: SAYS.to.default(null),
  seats: SAYS.seats.default(null),
  owner: SAYS.owner.default(null),
  note: SAYS.note.default(''),
  payments: SAYS.payments.exactOptional(),
  rate: SAYS.rate.exactOptional(),
  ...AUTHOR,
});

/** Which procurement is meant. */
const WHICH = z.string().min(1).max(64).describe('The id of the procurement (read_costs)');

/** A procurement to change. */
const CHANGE = z
  .strictObject(SAYS)
  .exactPartial()
  .extend({ cost: WHICH, ...AUTHOR });

/** A procurement to remove or to bring back. */
const ONE = z.strictObject({ cost: WHICH, ...AUTHOR });

/** What an agent sends to record a procurement. */
export type AgentCost = z.input<typeof COST>;

/** A step on a procurement: the use case's name of it, what the history says, and the procurement it leaves. */
interface Step {
  readonly action: CostAction;
  readonly said: string;
  readonly cost: GanttCost;
}

/** Keep the procurement, the history saying what an agent did to it. */
async function kept(
  services: Services,
  { action, cost, said }: Step,
  { caller, ...why }: Signing,
): Promise<{ readonly cost: GanttCost }> {
  const line = { ...(await signed(services, caller, { action, ...why })), summary: `${said} ${cost.title}` };
  return { cost: await services.costs.save(cost, line, caller.rights) };
}

/** The procurement of this id among those the person the agent acts for sees. */
async function costOf(services: Services, id: string, caller: Caller): Promise<GanttCost> {
  const { costs = [] } = planSeen((await services.plan.last()).plan, await viewerIn(services, caller));
  const cost = costs.find((one) => one.id === id);
  if (cost === undefined) throw new RefusedError(`No procurement «${id}» among those that may be seen`);
  return cost;
}

/** The procurement of this id among those removed that the person the agent acts for saw. */
async function removedOf({ costs }: { readonly costs: CostsService }, id: string, caller: Caller): Promise<GanttCost> {
  const cost = await costs.removed(id, caller.rights);
  if (cost === null) throw new RefusedError(`No procurement «${id}» was removed`);
  return cost;
}

/** The rate an agent says, with its source; nothing when it says none. */
function ratedBy(rate: number | undefined): Pick<GanttCost, 'rate' | 'rateSource'> {
  return rate === undefined ? {} : { rate, rateSource: 'manual' };
}

/** The procurement with the fields an agent says in place of its own; one that is no overhead any more has no category. */
async function changedBy(services: Services, sent: z.infer<typeof CHANGE>, caller: Caller): Promise<GanttCost> {
  const { project: called, rate } = sent;
  const held = await costOf(services, sent.cost, caller);
  const filed = called === undefined ? {} : { project: await filedIn(services, called, caller) };
  const asked = { ...without(sent, ['cost', 'by', 'comment', 'project', 'rate']), ...filed, ...ratedBy(rate) };
  if (Object.keys(asked).length === 0) throw new RefusedError('Name at least one field to change');
  const isOther = asked.kind === undefined || asked.kind === 'overhead';
  return { ...(isOther ? held : without(held, ['category'])), ...asked };
}

/** A tool that takes a procurement by its id alone: what it is called and does, and where it finds the procurement. */
function onOne(
  named: { readonly name: string; readonly title: string; readonly description: string; readonly need: Need },
  words: Omit<Step, 'cost'>,
  find: typeof costOf,
): Registering {
  return tool({
    ...{ ...named, hints: CHANGES, input: ONE },
    run: async (services, { cost: id, ...why }, caller) =>
      kept(services, { ...words, cost: await find(services, id, caller) }, { ...why, caller }),
  });
}

/** The tools of the procurements. */
export const COSTS: readonly Registering[] = [
  tool({
    ...{ name: 'record_cost', title: 'Record a procurement', hints: ADDS, need: OF_COSTS.added, input: COST },
    description:
      'Adds a procurement, a fee, or another cost of the company (rent, bank, accounting, legal, taxes, office), as ' +
      'their windows do.',
    run: async (services, { by, comment, project: called, rate, ...said }, caller) => {
      const project = await filedIn(services, called, caller);
      const cost = { ...said, ...ratedBy(rate), id: null, project, log: [] };
      return kept(services, { action: 'cost.add', cost, said: 'added' }, { caller, by, comment });
    },
  }),
  tool({
    ...{ name: 'change_cost', title: 'Change a procurement', hints: CHANGES, need: OF_COSTS.changed, input: CHANGE },
    description:
      'Changes the fields named of a procurement, a fee or another cost of the company and leaves the others as they are.',
    run: async (services, sent, caller) => {
      const step = { action: 'cost.edit' as const, cost: await changedBy(services, sent, caller), said: 'changed' };
      return kept(services, step, { caller, by: sent.by, comment: sent.comment });
    },
  }),
  onOne(
    {
      ...{ name: 'remove_cost', title: 'Remove a procurement', need: OF_COSTS.deleted },
      description: 'Removes a procurement entered by mistake. restore_cost brings it back.',
    },
    { action: 'cost.delete', said: 'removed' },
    costOf,
  ),
  onOne(
    {
      ...{ name: 'restore_cost', title: 'Bring a procurement back', need: OF_COSTS.added },
      description: 'Brings back a procurement that was removed, as it was, with its history.',
    },
    { action: 'cost.restore', said: 'brought back' },
    removedOf,
  ),
];
