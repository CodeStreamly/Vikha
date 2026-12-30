// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money: the one-time import of the payments file, recording money received, and changing a payment's own terms.
 *
 * @remarks
 * Recording keeps the receipts and the log entry in one transaction, then puts the saved payment into the last plan,
 * so the next page load shows it without pulling the tasks again. A deleted receipt is kept, so the «Undo» that
 * follows a delete brings it back (`domain/restoring.ts`).
 */
import type {
  DebtChange,
  GanttPayment,
  GanttPlan,
  GanttReceipt,
  ReceiptChange,
  RoleAct,
  TermsChange,
} from '@vikha/domain';
import { pickedOut, remembered } from '../domain/changingProjects.ts';
import { changedTerms, type TermsAsked } from '../domain/changingTerms.ts';
import { unchangedSince } from '../domain/conflict.ts';
import { checkSaid } from '../domain/debts.ts';
import { imported } from '../domain/importing.ts';
import { mayName, NamingRefusedError, NOT_REMEMBERED } from '../domain/naming.ts';
import { knownWith } from '../domain/projects.ts';
import { shown, whyUnplaced } from '../domain/placing.ts';
import { logged, record, RefusedError } from '../domain/recording.ts';
import { actsOnReceipts, receiptChanged, receiptsUnchanged, restoredReceipts } from '../domain/restoring.ts';
import { LackingRightError, OF_PAYMENTS } from '../domain/needs.ts';
import type { Rights } from '../domain/rights.ts';
import { withItemsSeen } from '../domain/seenItems.ts';
import { paymentAmong } from '../domain/seenMoney.ts';
import { paymentMoved, termsOf, type StoredPayment, type StoredReceipt } from '../domain/stored.ts';
import type { Assignment, Clock, Opened, PaymentStep, PaymentsFile, PaymentsStore } from './ports.ts';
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

/** A record as its person opened it, and their rights: one of a project where they do not see it is not found for them. */
export interface OpenedAmong extends Opened {
  readonly rights: Rights;
}

/** Importing the payments file and recording money received. */
export class PaymentsService {
  readonly #books: Books;

  /** A service over these books. */
  constructor(books: Books) {
    this.#books = books;
  }

  /**
   * Add the payments file's payments the database does not hold yet; returns what was added and what was not placed.
   *
   * @throws RefusedError when there is no file.
   */
  async importFile(file: PaymentsFile): Promise<string[]> {
    const doc = await file.read();
    if (doc === null) throw new RefusedError('no payments file to import');
    const { plan } = await this.#books.plans.last();
    const got = imported(doc, plan);
    const added = await this.#books.payments.load(got, this.#books.clock.minute());
    await this.#books.plans.reloadPayments();
    const gaps = got.gaps.filter((gap) => added.some((id) => gap.startsWith(`${id}:`)));
    return [`added: ${added.join(', ') || 'nothing new'}`, ...gaps];
  }

  /**
   * Record money received on one payment, opened at version `opened.seen` (the length of its log then).
   *
   * @throws NotFoundError (also for a payment of a project its person does not see), RefusedError or ConflictError
   * (its message goes to the form).
   */
  async save(opened: OpenedAmong, received: readonly GanttReceipt[], change: ReceiptChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const { id } = opened;
    const { plan } = await plans.last();
    const stored = this.#now(await payments.get(id));
    const reached = plan.projects.filter((p) => opened.rights.may('payments', 'see', p.id));
    const projects = new Set(reached.map((p) => p.id));
    const byKey = new Map(plan.items.map((item) => [item.key, item]));
    if (stored === null || whyUnplaced(stored, projects, byKey) !== null) throw new NotFoundError(id);
    refuseUnlessMay(opened.rights, [stored.project], actsOnReceipts(change.action));
    receiptsUnchanged(stored.log, opened.seen, change.action);
    const people = new Set(plan.people.map((p) => p.id));
    const sent = record(stored, received, { change, people, today: clock.today() });
    refuseUnlessMay(opened.rights, [stored.project], actsOnReceipts(change.action, stored.received, sent));
    const kept = keeping(stored, { opened, received: sent, step: logged(change, clock.minute()) });
    const saved = await payments.keepReceipts(kept.opened, kept.received, kept.step);
    await plans.reloadPayments();
    return answered(this.#now(saved), plan, opened.rights);
  }

  /** The payment of the project it is of now, and of the task by the key it has now, when either is called anew. */
  #now<Kept extends StoredPayment | null>(payment: Kept): Kept | StoredPayment {
    return payment === null ? payment : paymentMoved(payment, this.#books.plans.calledNow());
  }

  /**
   * Change the payment's own terms, or put back those it had before a line of its history, as a new line; one the
   * chart could not place yet takes them too.
   *
   * @remarks
   * Asked to remember the name the payment was filed under, the project it goes to keeps that among its former names,
   * in the same step or not at all.
   *
   * @throws NotFoundError (also for a payment of a project its person does not see), RefusedError or ConflictError
   * (its message goes to the form).
   */
  async change(opened: OpenedAmong, asked: TermsAsked, change: Omit<TermsChange, 'summary'>): Promise<GanttPayment> {
    const { plan } = await this.#books.plans.last();
    const stored = await this.#held(opened);
    const { payments, plans, clock } = this.#books;
    const reached = plan.projects.filter((p) => opened.rights.may('payments', 'see', p.id));
    const { terms, summary } = changedTerms(stored, asked, {
      change,
      people: new Set(plan.people.map((p) => p.id)),
      projects: new Map(reached.map((p) => [p.id, p.name])),
      currencies: new Set(Object.keys(plan.finance?.rates ?? {})),
    });
    refuseUnlessMay(opened.rights, [terms.project]);
    const entry = logged({ ...change, summary }, clock.minute());
    const assignment = { terms, step: { ...entry, before: termsOf(stored) } };
    if ('terms' in asked && asked.remember === true) {
      if (!mayName(opened.rights, terms.project)) throw new NamingRefusedError(NOT_REMEMBERED);
      const saved = await this.#assigned(opened, assignment, stored.label);
      return answered(this.#now(saved), plan, opened.rights);
    }
    const saved = await payments.keepTerms(opened, terms, assignment.step);
    await plans.reloadPayments();
    return answered(this.#now(saved), plan, opened.rights);
  }

  /**
   * Keep as a line of the payment's history that its money has not come by its day, or that this is taken back.
   *
   * @throws NotFoundError (also for a payment of a project its person does not see), RefusedError or ConflictError
   * (its message goes to the window).
   */
  async say(opened: OpenedAmong, change: DebtChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const { plan } = await plans.last();
    const stored = await this.#held(opened);
    const byKey = new Map(plan.items.map((item) => [item.key, item]));
    checkSaid(shown(stored, byKey), change, { ...plan, today: clock.today() });
    const saved = await payments.keepSaid(opened, logged(change, clock.minute()));
    await plans.reloadPayments();
    return answered(this.#now(saved), plan, opened.rights);
  }

  /** The payment to change, of a project where its person may, as it was when they opened it. */
  async #held(opened: OpenedAmong): Promise<StoredPayment> {
    const stored = this.#now(await this.#books.payments.get(opened.id));
    if (stored === null || !opened.rights.may('payments', 'see', stored.project)) throw new NotFoundError(opened.id);
    refuseUnlessMay(opened.rights, [stored.project]);
    unchangedSince(stored.log, opened.seen, 'payment');
    return stored;
  }

  /** The payment assigned, and this name kept among those its project had, the plan drawn again with both. */
  async #assigned(opened: OpenedAmong, assignment: Assignment, name: string): Promise<StoredPayment> {
    const { payments, plans, clock } = this.#books;
    const { plan } = await plans.last();
    const { terms, step } = assignment;
    const people = new Set(plan.people.map((p) => p.id));
    const by = { by: step.by, people, rights: opened.rights, today: clock.today(), at: step.at };
    return plans.rebuiltAfter((keptUnder) =>
      payments.keepAssigned(opened, assignment, (known) =>
        remembered(pickedOut(knownWith(known, plan.projects), terms.project), name, { ...by, keptUnder }),
      ),
    );
  }
}

/**
 * Refuses somebody who may not do all of this with the payments of each of these projects.
 *
 * @throws LackingRightError when they may not.
 */
function refuseUnlessMay(
  rights: Rights,
  projects: readonly (string | null)[],
  acts: readonly RoleAct[] = ['change'],
): void {
  const isOpen = projects.every((project) => acts.every((act) => rights.may('payments', act, project)));
  if (!isOpen) throw new LackingRightError(OF_PAYMENTS.changed);
}

/** The saved payment as this plan shows it to one with these rights. */
function answered(saved: StoredPayment, plan: GanttPlan, rights: Rights): GanttPayment {
  return paymentAmong(
    shown(saved, new Map(plan.items.map((item) => [item.key, item]))),
    rights.projects('payments', 'see'),
    new Set(withItemsSeen(plan, rights).items.map(({ key }) => key)),
  );
}

/** What a payment's save keeps: over which version, the receipts, and the step its log gets. */
interface Keeping {
  readonly opened: Opened;
  readonly received: readonly StoredReceipt[];
  readonly step: PaymentStep;
}

/**
 * What to keep for a change sent on the payment as stored: the version it is kept over, the receipts and the step, with
 * the receipt it changed.
 *
 * @remarks
 * A restore is sent on the version before the delete, and brings back the receipt the delete's step kept, over the
 * version after it.
 *
 * @throws RefusedError when a restore has nothing to bring back, or not what was sent.
 */
function keeping(stored: StoredPayment, { opened, received, step }: Keeping): Keeping {
  if (step.action !== 'receipt.restore') return { opened, received, step: stepOver(stored, received, step) };
  const back = restoredReceipts(stored.received, received, stored.log[opened.seen]?.receipt?.before ?? null);
  return { opened: { id: opened.id, seen: opened.seen + 1 }, received: back, step: stepOver(stored, back, step) };
}

/** The step with the one receipt it changed, when it changed one. */
function stepOver(stored: StoredPayment, received: readonly StoredReceipt[], step: PaymentStep): PaymentStep {
  const receipt = receiptChanged(stored.received, received);
  return receipt === undefined ? step : { ...step, receipt };
}
