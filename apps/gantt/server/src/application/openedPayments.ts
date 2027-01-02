// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment as its person opened it: found among those they see, held at their version, checked against the plan it is
 * on, and answered as the plan shows it to them.
 *
 * @remarks
 * Shared by every use case that saves one.
 */
import type { GanttPayment, GanttPlan, RoleAct } from '@vikha/domain';
import type { TermsChecking } from '../domain/checkingTerms.ts';
import { unchangedSince } from '../domain/conflict.ts';
import { startingFinance } from '../domain/importing.ts';
import { LackingRightError, OF_PAYMENTS } from '../domain/needs.ts';
import { shown } from '../domain/placing.ts';
import { financeOf } from '../domain/planningRates.ts';
import type { Rights } from '../domain/rights.ts';
import { withItemsSeen } from '../domain/seenItems.ts';
import { paymentAmong, withMoneySeen } from '../domain/seenMoney.ts';
import { paymentMoved, type StoredPayment } from '../domain/stored.ts';
import type { Saver } from './author.ts';
import type { Clock, Opened, PaymentsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** No such payment or procurement, or one the plan does not show. */
export class NotFoundError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NotFoundError';
}

/** What recording money needs: the payments in our database, the plan they are drawn on, and the clock. */
export interface Books {
  readonly payments: PaymentsStore;
  readonly plans: PlanService;
  readonly clock: Clock;
}

/** A record as its person opened it, and who saves it: one of a project where they do not see it is not found for them. */
export interface OpenedAmong extends Opened, Saver {}

/** The payment of the project it is of now, and of the task by the key it has now, when either is called anew. */
export function calledNow<Kept extends StoredPayment | null>({ plans }: Books, payment: Kept): Kept | StoredPayment {
  return payment === null ? payment : paymentMoved(payment, plans.calledNow());
}

/**
 * Refuses somebody who may not do all of this with the payments of the project.
 *
 * @throws LackingRightError when they may not.
 */
export function refuseUnlessMay(rights: Rights, project: string | null, acts: readonly RoleAct[] = ['change']): void {
  const isOpen = acts.every((act) => rights.may('payments', act, project));
  if (!isOpen) throw new LackingRightError(OF_PAYMENTS.changed);
}

/**
 * The payment to change, of a project where its person may, as it was when they opened it.
 *
 * @throws NotFoundError when they see no such payment; LackingRightError; ConflictError when it changed since.
 */
export async function heldPayment(
  books: Books,
  { id, seen, rights }: Omit<OpenedAmong, 'heldStill'>,
): Promise<StoredPayment> {
  const stored = calledNow(books, await books.payments.get(id));
  if (stored === null || !rights.may('payments', 'see', stored.project)) throw new NotFoundError(id);
  refuseUnlessMay(rights, stored.project);
  unchangedSince(stored.log, seen, 'payment');
  return stored;
}

/**
 * What the terms one with these rights asks for are checked against: this plan, the currencies they are told a rate of,
 * kept or offered, among it.
 */
export function checkingIn(
  { plan, rights }: { readonly plan: GanttPlan; readonly rights: Rights },
  clock: Clock,
): Omit<TermsChecking, 'by'> & { readonly people: ReadonlySet<string> } {
  const reached = plan.projects.filter(({ id }) => rights.may('payments', 'see', id));
  const told = withMoneySeen(plan, plan, rights).finance ?? financeOf(startingFinance(null), null);
  const { reporting, rates, offered, paidShare } = told;
  return {
    people: new Set(plan.people.map(({ id }) => id)),
    projects: new Map(reached.map(({ id, name }) => [id, name])),
    currencies: new Set([reporting, ...Object.keys({ ...rates, ...offered })]),
    ...{ today: clock.today(), at: clock.minute(), paidShare },
  };
}

/** The saved payment as this plan shows it to one with these rights. */
export function answered(
  books: Books,
  saved: StoredPayment,
  { plan, rights }: { plan: GanttPlan; rights: Rights },
): GanttPayment {
  return paymentAmong(
    shown(calledNow(books, saved), new Map(plan.items.map((item) => [item.key, item]))),
    rights.projects('payments', 'see'),
    new Set(withItemsSeen(plan, rights).items.map(({ key }) => key)),
  );
}
