// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment added, taken out and put back: each kept with its line of the history in one transaction, then in the last
 * plan at once.
 */
import type { GanttPayment, OutKind, PaymentOut, StandingChange } from '@vikha/domain';
import { addedPayment, type PaymentSent } from '../domain/addingPayment.ts';
import { startingFinance } from '../domain/importing.ts';
import { LackingRightError, OF_PAYMENTS } from '../domain/needs.ts';
import { putBack, takenOut, type StandingStep } from '../domain/standing.ts';
import type { StoredPayment } from '../domain/stored.ts';
import type { Saver } from './author.ts';
import { answered, checkingIn, heldPayment, type Books, type OpenedAmong } from './openedPayments.ts';
import { planToSave } from './planAsked.ts';

/** A change of whether a payment stands, as it is asked for: its summary is the server's. */
type StandingAsked = Omit<StandingChange, 'summary'>;

/** Who adds a payment and what they say of it. */
export interface PaymentAsked extends Saver {
  readonly change: StandingAsked;
}

/** What a payment is kept with: how it is taken out, or null once it is back, and the line of its log. */
interface Standing {
  readonly out: PaymentOut | null;
  readonly step: StandingStep;
}

/**
 * Add a payment on a project where its person creates them; the first one of a workspace starts its money settings.
 *
 * @throws RefusedError with the reason the form shows; LackingRightError when they create no payments there.
 */
export async function addPayment(books: Books, sent: PaymentSent, asked: PaymentAsked): Promise<GanttPayment> {
  const { payments, plans, clock } = books;
  const { built, saver } = await planToSave(plans, asked);
  const { plan } = built;
  const { rights, change } = saver;
  const adding = addedPayment(sent, { ...checkingIn({ plan, rights }, clock), change });
  if (!rights.may('payments', 'create', adding.project)) throw new LackingRightError(OF_PAYMENTS.added);
  const saved = await payments.add(adding, startingFinance(clock.minute()));
  await plans.reloadPayments();
  return answered(books, saved, { plan, rights });
}

/** Keep on the opened payment what this makes of it, and answer it as its person is shown it. */
async function keepStanding(
  books: Books,
  opened: OpenedAmong,
  standing: (stored: StoredPayment, people: ReadonlySet<string>) => Standing,
): Promise<GanttPayment> {
  const { payments, plans } = books;
  const { built, saver } = await planToSave(plans, opened);
  const { plan } = built;
  const stored = await heldPayment(books, saver);
  const { out, step } = standing(stored, new Set(plan.people.map(({ id }) => id)));
  const saved = await payments.keepOut(opened, out, step);
  await plans.reloadPayments();
  return answered(books, saved, { plan, rights: saver.rights });
}

/**
 * Take the opened payment out for a reason: it will not come, or it was added by mistake.
 *
 * @throws NotFoundError, LackingRightError, RefusedError or ConflictError (its message goes to the window).
 */
export function takeOutPayment(
  books: Books,
  opened: OpenedAmong,
  asked: { readonly kind: OutKind; readonly change: StandingAsked },
): Promise<GanttPayment> {
  const { kind, change } = asked;
  const at = books.clock.minute();
  return keepStanding(books, opened, (stored, people) => takenOut(stored, kind, { change, people, at }));
}

/**
 * Put the opened payment back as it was before it was taken out.
 *
 * @throws NotFoundError, LackingRightError, RefusedError or ConflictError (its message goes to the window).
 */
export function putBackPayment(books: Books, opened: OpenedAmong, change: StandingAsked): Promise<GanttPayment> {
  const at = books.clock.minute();
  return keepStanding(books, opened, (stored, people) => ({
    out: null,
    step: putBack(stored, { change, people, at }),
  }));
}
