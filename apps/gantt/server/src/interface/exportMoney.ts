// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The money as an exported file holds it: every payment with its history, those off the chart too, and the procurements. */
import { AMOUNT_WHYS, OUT_KINDS } from '@vikha/domain';
import { z } from 'zod';
import { COST } from './costBodies.ts';
import { RECEIPT } from './paymentBodies.ts';

/** Text that is there, and text or none. */
const SAID = z.string();
const TEXT = SAID.nullable();

/** Who said something of a payment, and when. */
const TOLD = { by: SAID, at: SAID };

/** What a payment depends on while it is in question. */
const QUESTION = z.object({ on: SAID, ...TOLD });

/** How and why a payment was taken out. */
const OUT = z.object({ kind: z.enum(OUT_KINDS), comment: SAID, ...TOLD });

/** What a payment may leave open; a file written before it could says none of it. */
const OPEN = {
  amountWhy: z.enum(AMOUNT_WHYS).nullable().exactOptional(),
  awaitedSince: TEXT.exactOptional(),
  question: QUESTION.nullable().exactOptional(),
};

/** What every payment is of, on the chart or off it. */
const OWED = {
  ...{ title: SAID, amount: z.number().nullable(), currency: SAID, dueByContract: TEXT },
  ...OPEN,
};

/** The terms of a payment on the chart. */
const TERMS = { ...OWED, project: SAID, termsDays: z.number() };

/** Every action of a payment's history. */
const PAYMENT_ACTION = z.enum([
  ...(['receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore'] as const),
  ...(['payment.add', 'payment.edit', 'payment.assign', 'payment.restore'] as const),
  ...(['payment.out', 'payment.back', 'payment.notCome', 'payment.unsaid'] as const),
]);

/** A receipt as a line of the history keeps it, or none. */
const LOGGED_RECEIPT = RECEIPT.and(z.object({ currency: SAID })).nullable();

/** What a line changed, as it was before: the terms, the question alone, or how the payment was taken out. */
const BEFORE = z.object({ ...TERMS, out: OUT, step: z.number() }).exactPartial();

/** A payment's history. */
const PAYMENT_LOG = z.array(
  z.object({
    ...{ ...TOLD, agent: SAID.exactOptional(), summary: SAID, comment: SAID },
    closed: z.literal(true).exactOptional(),
    action: PAYMENT_ACTION,
    before: BEFORE.exactOptional(),
    receipt: z.object({ before: LOGGED_RECEIPT, after: LOGGED_RECEIPT }).exactOptional(),
  }),
);

/** A payment of the plan. */
const PAYMENT = z.object({
  id: SAID,
  ...TERMS,
  ...{ epic: TEXT, task: TEXT },
  invoices: z.array(z.object({ id: SAID, number: TEXT, date: SAID, amount: z.number() })),
  received: z.array(RECEIPT),
  trigger: z.enum(['before', 'after']).exactOptional(),
  out: OUT.nullable().exactOptional(),
  log: PAYMENT_LOG.exactOptional(),
});

/** A payment the chart cannot place. */
const UNPLACED = z.object({
  id: SAID,
  ...OWED,
  project: SAID.exactOptional(),
  label: SAID,
  received: z.array(RECEIPT),
  reason: z.enum(['noProject', 'noDate']),
  out: OUT.nullable().exactOptional(),
  log: PAYMENT_LOG.exactOptional(),
});

/** The money. */
export const MONEY = z.object({
  finance: z.object({ reporting: SAID, rates: z.record(SAID, z.number()), paidShare: z.number() }).nullable(),
  payments: z.array(PAYMENT),
  unplaced: z.array(UNPLACED),
  costs: z.array(COST),
});
