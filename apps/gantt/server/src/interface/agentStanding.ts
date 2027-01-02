// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools that add a payment and take one out, by the use cases and the rules of the page.
 *
 * @remarks
 * A payment taken out is put back by `restore_payment` (`agentPayments.ts`).
 *
 * @security every save - a payment is added only on a project where the person the agent acts for creates payments, and
 *   taken out only where they change them, as on the page
 */
import { OUT_KINDS } from '@vikha/domain';
import { z } from 'zod';
import { OF_PAYMENTS } from '../domain/needs.ts';
import { found, SAID_OF_PAYMENT, WHICH } from './agentPayments.ts';
import type { Registering } from './agentPlaces.ts';
import { AUTHOR, projectSaid, signed } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';

/** The payment to add. */
const NEW = z.strictObject({
  project: SAID_OF_PAYMENT.project,
  title: z.string().describe('What it is paid for'),
  amount: z.number().exactOptional(),
  amountWhy: SAID_OF_PAYMENT.amountWhy.exactOptional(),
  awaitedSince: SAID_OF_PAYMENT.awaitedSince.exactOptional(),
  currency: z.string().describe('The currency of the contract, as EUR'),
  dueByContract: SAID_OF_PAYMENT.dueByContract,
  question: z.string().exactOptional().describe('What the payment depends on, while it is in question that it comes'),
  ...AUTHOR,
});

/** The payment to take out, and how. */
const OUT = z.strictObject({
  payment: WHICH,
  kind: z
    .enum(OUT_KINDS)
    .describe('wontCome: it will not come, and stays in sight; mistake: it was added by mistake, and leaves the list'),
  ...AUTHOR,
});

/** The tools that add a payment and take one out. */
export const STANDING: readonly Registering[] = [
  tool({
    ...{ name: 'add_payment', title: 'Add a payment', hints: ADDS, need: OF_PAYMENTS.added, input: NEW },
    description:
      'Adds a payment agreed with the client on a project, for one who may create its payments: its amount, or why ' +
      'there is none yet; its day by contract, or that none is agreed; and, when it is not sure to come, what it ' +
      'depends on. A payment already there is changed by change_payment.',
    run: async (services, { by, comment, project, question, ...said }, caller) => {
      const change = await signed(services, caller, { action: 'payment.add', by, comment });
      const doubted = question === undefined ? {} : { question: { on: question } };
      const sent = { ...said, ...doubted, project: await projectSaid(services, project, caller) };
      return {
        payment: await services.money.add(sent, { rights: caller.rights, heldStill: caller.heldStill, change }),
      };
    },
  }),
  tool({
    ...{ name: 'take_out_payment', title: 'Take a payment out', hints: CHANGES, need: OF_PAYMENTS.changed, input: OUT },
    description:
      'Takes a payment out for a reason, for one who may change the payments of its project: it stays in the ' +
      'history, is counted in no sum and raises no problem. One with money received is not taken out. ' +
      'restore_payment without a step puts it back.',
    run: async (services, { payment: id, kind, by, comment }, caller) => {
      const change = await signed(services, caller, { action: 'payment.out', by, comment });
      const { opened } = await found(services, id, caller);
      return { payment: await services.money.takeOut(opened, kind, change) };
    },
  }),
];
