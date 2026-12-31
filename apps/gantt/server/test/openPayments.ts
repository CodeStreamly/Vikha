// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments not settled yet, over the fixtures' first payment (1,000 EUR of the website by contract on 28 Dec 2026): with
 * no amount, in question, taken out; what is sent to add one, and the changes that add one, take it out and put it back.
 */
import type { PaymentOut, PaymentQuestion, StandingAction, StandingChange } from '@vikha/domain';
import type { PaymentSent } from '../src/domain/addingPayment.ts';
import type { changedTerms } from '../src/domain/changingTerms.ts';
import type { StoredPayment } from '../src/domain/stored.ts';
import { storedPayment } from './support.ts';

/** The unique part of an id our database gives a payment added here. */
export function makeUnique(): string {
  return '0b6e7c1e-54d3-4a3e-9d6b-1f2a3b4c5d6e';
}

/** An amount in euros the client works out, awaited since 20 Nov 2026. */
export const AWAITED = { currency: 'EUR', why: 'client', since: '2026-11-20' } as const;

/** That the payment depends on the board, said by pm-1 on 1 Dec 2026. */
export function makeQuestion(over: Partial<PaymentQuestion> = {}): PaymentQuestion {
  return { on: 'the board decides', by: 'pm-1', at: '2026-12-01T10:00', ...over };
}

/** An amount in euros nobody agreed yet. */
export const NOT_AGREED = { currency: 'EUR', why: 'notAgreed', since: null } as const;

/** That the payment will not come, said by pm-1 on 2 Dec 2026. */
export function makeOut(over: Partial<PaymentOut> = {}): PaymentOut {
  return { kind: 'wontCome', comment: 'the client stopped', by: 'pm-1', at: '2026-12-02T10:00', ...over };
}

/** Over what a payment's terms are judged on 3 Dec 2026 at 14:05: a plan of the website paid in dollars and euros. */
export function makeTermsGround(): Omit<Parameters<typeof changedTerms>[2], 'change'> {
  const projects = new Map([['acmewebsite', 'Acme — Website']]);
  const now = { today: '2026-12-03', at: '2026-12-03T14:05' };
  return { people: new Set(['pm-1']), projects, currencies: new Set(['USD', 'EUR']), ...now, paidShare: 0.95 };
}

/** What the page sends to add a payment: 1,200.50 dollars of the website by 15 Jan 2027. */
export function makePaymentSent(over: Partial<PaymentSent> = {}): PaymentSent {
  const named = { project: 'acmewebsite', title: 'Second part' };
  return { ...named, amount: 1200.5, currency: 'USD', dueByContract: '2027-01-15', ...over };
}

/** A change by pm-1 that adds a payment, takes it out for a reason or puts it back; only taking out gives a reason. */
export function standingChange(
  action: StandingAction,
  over: Partial<StandingChange> = {},
): Omit<StandingChange, 'summary'> {
  return { action, by: 'pm-1', comment: action === 'payment.out' ? 'the client stopped' : '', ...over };
}

/** The first payment with nothing received on it. */
export function makeUnpaid(over: Partial<StoredPayment> = {}): StoredPayment {
  return { ...storedPayment('PL-1'), received: [], ...over };
}
