// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money: the one-time import of the payments file, recording money received, changing a payment's own terms, and adding
 * a payment, taking it out and putting it back (`standingPayments.ts`).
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
  OutKind,
  ReceiptChange,
  StandingChange,
  TermsChange,
} from '@vikha/domain';
import type { PaymentSent } from '../domain/addingPayment.ts';
import { pickedOut, remembered } from '../domain/changingProjects.ts';
import { changedTerms, type TermsAsked } from '../domain/changingTerms.ts';
import { checkSaid } from '../domain/debts.ts';
import { imported } from '../domain/importing.ts';
import { mayName, NamingRefusedError, NOT_REMEMBERED } from '../domain/naming.ts';
import { knownWith } from '../domain/projects.ts';
import { shown, whyUnplaced } from '../domain/placing.ts';
import { logged, record, RefusedError } from '../domain/recording.ts';
import { actsOnReceipts, receiptChanged, receiptsUnchanged, restoredReceipts } from '../domain/restoring.ts';
import { refuseNoAmount, refuseWhileOut } from '../domain/standing.ts';
import type { StoredPayment, StoredReceipt } from '../domain/stored.ts';
import {
  answered,
  calledNow,
  checkingIn,
  heldPayment,
  NotFoundError,
  refuseUnlessMay,
  type Books,
  type OpenedAmong,
} from './openedPayments.ts';
import { planToSave } from './planAsked.ts';
import type { Assignment, Opened, PaymentsFile, PaymentStep } from './ports.ts';
import { addPayment, putBackPayment, takeOutPayment, type PaymentAsked } from './standingPayments.ts';

export { NotFoundError, type Books, type OpenedAmong } from './openedPayments.ts';

/** A payment to change, the plan it is on, and the rights its change is judged by. */
interface Standing extends Pick<OpenedAmong, 'rights'> {
  readonly stored: StoredPayment;
  readonly plan: GanttPlan;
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
    const { built, saver } = await planToSave(plans, opened);
    const { plan } = built;
    const { rights } = saver;
    const stored = calledNow(this.#books, await payments.get(id));
    const reached = plan.projects.filter((p) => rights.may('payments', 'see', p.id));
    const projects = new Set(reached.map((p) => p.id));
    const byKey = new Map(plan.items.map((item) => [item.key, item]));
    if (stored === null || whyUnplaced(stored, projects, byKey) === 'noProject') throw new NotFoundError(id);
    refuseUnlessMay(rights, stored.project, actsOnReceipts(change.action));
    receiptsUnchanged(stored.log, opened.seen, change.action);
    refuseWhileOut(stored);
    refuseNoAmount(stored);
    const people = new Set(plan.people.map((p) => p.id));
    const sent = record(stored, received, { change, people, today: clock.today() });
    refuseUnlessMay(rights, stored.project, actsOnReceipts(change.action, stored.received, sent));
    const kept = keeping(stored, { opened, received: sent, step: logged(change, clock.minute()) });
    const saved = await payments.keepReceipts(kept.opened, kept.received, kept.step);
    await plans.reloadPayments();
    return answered(this.#books, saved, { plan, rights });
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
    const { payments, plans, clock } = this.#books;
    const { stored, plan, rights } = await this.#standing(opened);
    const { terms, before, summary } = changedTerms(stored, asked, { ...checkingIn({ plan, rights }, clock), change });
    refuseUnlessMay(rights, terms.project);
    const assignment = { terms, step: { ...logged({ ...change, summary }, clock.minute()), before } };
    if ('terms' in asked && asked.remember === true) {
      if (!mayName(rights, terms.project)) throw new NamingRefusedError(NOT_REMEMBERED);
      const saved = await this.#assigned(opened, assignment, stored.label);
      return answered(this.#books, saved, { plan, rights });
    }
    const saved = await payments.keepTerms(opened, terms, assignment.step);
    await plans.reloadPayments();
    return answered(this.#books, saved, { plan, rights });
  }

  /** The payment to change, the plan it is on and its person's rights over that, refused while it is taken out. */
  async #standing(opened: OpenedAmong): Promise<Standing> {
    const { built, saver } = await planToSave(this.#books.plans, opened);
    const stored = await heldPayment(this.#books, saver);
    refuseWhileOut(stored);
    return { stored, plan: built.plan, rights: saver.rights };
  }

  /**
   * Keep as a line of the payment's history that its money has not come by its day, or that this is taken back.
   *
   * @throws NotFoundError (also for a payment of a project its person does not see), RefusedError or ConflictError
   * (its message goes to the window).
   */
  async say(opened: OpenedAmong, change: DebtChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const { stored, plan, rights } = await this.#standing(opened);
    const byKey = new Map(plan.items.map((item) => [item.key, item]));
    checkSaid(shown(stored, byKey), change, { ...plan, today: clock.today() });
    const saved = await payments.keepSaid(opened, logged(change, clock.minute()));
    await plans.reloadPayments();
    return answered(this.#books, saved, { plan, rights });
  }

  /** Add a payment, as `addPayment` says. */
  add(sent: PaymentSent, asked: PaymentAsked): Promise<GanttPayment> {
    return addPayment(this.#books, sent, asked);
  }

  /** Take the payment out for a reason, as `takeOutPayment` says. */
  takeOut(opened: OpenedAmong, kind: OutKind, change: Omit<StandingChange, 'summary'>): Promise<GanttPayment> {
    return takeOutPayment(this.#books, opened, { kind, change });
  }

  /** Put the payment back as it was, as `putBackPayment` says. */
  putBack(opened: OpenedAmong, change: Omit<StandingChange, 'summary'>): Promise<GanttPayment> {
    return putBackPayment(this.#books, opened, change);
  }

  /** The payment assigned, and this name kept among those its project had, the plan drawn again with both. */
  async #assigned(opened: OpenedAmong, assignment: Assignment, name: string): Promise<StoredPayment> {
    const { payments, plans, clock } = this.#books;
    const { plan } = await plans.last();
    const { terms, step } = assignment;
    const people = new Set(plan.people.map((p) => p.id));
    const by = { by: step.by, people, rights: opened.rights, today: clock.today(), at: step.at };
    return plans.rebuiltAfterNaming(
      (keptUnder) =>
        payments.keepAssigned(opened, assignment, (known) =>
          remembered(pickedOut(knownWith(known, plan.projects), terms.project), name, { ...by, keptUnder }),
        ),
      opened.heldStill,
    );
  }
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
