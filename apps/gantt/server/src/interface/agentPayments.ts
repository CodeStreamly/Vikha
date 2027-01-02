// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of a payment already there: its terms changed and put back, one taken out put back, and what is said
 * of money that has not come, by the use cases and the rules of the page.
 *
 * @remarks
 * What was sent is laid over the payment as the plan holds it then. Its receipts: `agentReceipts.ts`; one added or taken
 * out: `agentStanding.ts`.
 *
 * @security every save - only on a payment the person the agent acts for sees, and a name remembered only by one who may
 *   change what the project is called, as on the page
 */
import { AMOUNT_WHYS, type GanttPayment, type UnplacedPayment } from '@vikha/domain';
import { z } from 'zod';
import type { OpenedAmong } from '../application/money.ts';
import { OF_PAYMENTS } from '../domain/needs.ts';
import { RefusedError } from '../domain/recording.ts';
import { planSeen } from '../domain/seen.ts';
import type { Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { viewerIn } from './agentReach.ts';
import { AUTHOR, projectSaid, signed } from './agentRecords.ts';
import { tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import type { Services } from './services.ts';

/** Which payment is meant. */
export const WHICH = z.string().min(1).max(64).describe('The id of the payment (read_payments)');

/** What a payment says of itself, whether it is added or changed. */
export const SAID_OF_PAYMENT = {
  project: z.string().describe('The project, by its id, its name, its code or a former name'),
  dueByContract: z.string().nullable().describe('The day by contract; null: not agreed'),
  amountWhy: z.enum(AMOUNT_WHYS).describe('Why there is no amount: notAgreed, or client while the client works it out'),
  awaitedSince: z
    .string()
    .describe('Since what day the amount the client works out is awaited, YYYY-MM-DD, today at the latest'),
};

/** The terms to change. */
const TERMS = z
  .strictObject({
    ...{ ...SAID_OF_PAYMENT, title: z.string(), currency: z.string() },
    amount: z.number().describe('The amount; it ends why there was none'),
    question: z
      .string()
      .nullable()
      .describe('What the payment depends on, while it is in question that it comes; null: it will come'),
    termsDays: z.number().describe('The days the client has to pay'),
  })
  .exactPartial()
  .extend({
    payment: WHICH,
    remember: z
      .boolean()
      .default(false)
      .describe('Only for a payment off the chart: true, and its project keeps the name it was filed under as its own'),
    ...AUTHOR,
  });

/** The terms to put back, or the payment itself. */
const RESTORE_TERMS = z.strictObject({
  payment: WHICH,
  step: z
    .number()
    .int()
    .min(0)
    .exactOptional()
    .describe(
      'The line of its history to go back before: the step its «before» gives; none: a payment taken out is put back',
    ),
  ...AUTHOR,
});

/** What is said of money that is late. */
const LATE = z.strictObject({
  payment: WHICH,
  takeBack: z.boolean().default(false).describe('true: takes back that the money has not come'),
  ...AUTHOR,
});

/** The payment a save is made on: as its person sees it, on the chart or off it, and the version it is opened at. */
export interface Found {
  readonly payment: GanttPayment | UnplacedPayment;
  readonly opened: OpenedAmong;
}

/** The payment of this id among those the person the agent acts for sees, those off the chart too. */
export async function found(services: Services, id: string, caller: Caller): Promise<Found> {
  const seen = planSeen((await services.plan.last()).plan, await viewerIn(services, caller));
  const payment = [...(seen.payments ?? []), ...(seen.unplaced ?? [])].find((one) => one.id === id);
  if (payment === undefined) throw new RefusedError(`No payment «${id}» among those that may be seen`);
  return {
    payment,
    opened: { id, seen: payment.log?.length ?? 0, rights: caller.rights, heldStill: caller.heldStill },
  };
}

/** Whether the payment is off the chart, a name to remember being taken only then. */
function isAssigned({ payment }: Found, remember: boolean): boolean {
  const isOff = 'reason' in payment;
  if (remember && !isOff) throw new RefusedError('Only a payment off the chart was filed under another name');
  return isOff;
}

/** Change the terms said of the payment; one off the chart is put in its place by them. */
async function changedTerms(
  services: Services,
  { payment: id, by, comment, remember, project, question, ...said }: z.infer<typeof TERMS>,
  caller: Caller,
): Promise<{ readonly payment: GanttPayment }> {
  const held = await found(services, id, caller);
  const action = isAssigned(held, remember) ? ('payment.assign' as const) : ('payment.edit' as const);
  const filed = project === undefined ? {} : { project: await projectSaid(services, project, caller) };
  const doubted = question === undefined ? {} : { question: question === null ? null : { on: question } };
  const terms = { ...said, ...filed, ...doubted };
  if (Object.keys(terms).length === 0) throw new RefusedError('Name at least one field to change');
  const change = await signed(services, caller, { action, by, comment });
  return { payment: await services.money.change(held.opened, { terms, remember }, change) };
}

/** Put back what the payment said before a line of its history, or the payment itself when no line is named. */
async function putBack(
  services: Services,
  { payment: id, step, by, comment }: z.infer<typeof RESTORE_TERMS>,
  caller: Caller,
): Promise<{ readonly payment: GanttPayment }> {
  const { opened } = await found(services, id, caller);
  if (step === undefined) {
    const change = await signed(services, caller, { action: 'payment.back', by, comment });
    return { payment: await services.money.putBack(opened, change) };
  }
  const change = await signed(services, caller, { action: 'payment.restore', by, comment });
  return { payment: await services.money.change(opened, { step }, change) };
}

/** The tools of the payments already there. */
export const PAYMENTS: readonly Registering[] = [
  tool({
    ...{ name: 'change_payment', title: 'Change a payment', hints: CHANGES, need: OF_PAYMENTS.changed, input: TERMS },
    description:
      'Changes the fields named of a payment and leaves the others as they are: its project, title, amount or why ' +
      'there is none, currency, day by contract, days to pay, and whether it is in question that it comes. A payment ' +
      'off the chart (unplaced) is put in its place by the project or the day it lacks.',
    run: changedTerms,
  }),
  tool({
    ...{ name: 'restore_payment', title: 'Put a payment back', hints: CHANGES, need: OF_PAYMENTS.changed },
    input: RESTORE_TERMS,
    description:
      'Puts back what a payment said before a line of its history that changed it, as a new line; with no line named, ' +
      'puts back a payment that was taken out, as it was before.',
    run: putBack,
  }),
  tool({
    ...{
      name: 'say_money_not_come',
      title: 'Say that late money has not come',
      hints: CHANGES,
      need: OF_PAYMENTS.changed,
    },
    input: LATE,
    description:
      'Says of a payment whose day has passed that its money has not come: until somebody does, Vikha asks whether it ' +
      'did. takeBack takes that back.',
    run: async (services, { payment: id, takeBack, by, comment }, caller) => {
      const { opened } = await found(services, id, caller);
      const [action, said] = takeBack
        ? (['payment.unsaid', 'took back that the money has not come'] as const)
        : (['payment.notCome', 'the money has not come'] as const);
      const change = await signed(services, caller, { action, by, comment });
      return { payment: await services.money.say(opened, { ...change, summary: said }) };
    },
  }),
];
