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
import type { Access, GanttPayment, GanttPlan, GanttReceipt, ReceiptChange, TermsChange } from '@vikha/domain';
import { changedTerms, type TermsAsked } from '../domain/changingTerms.ts';
import { unchangedSince } from '../domain/conflict.ts';
import { imported } from '../domain/importing.ts';
import { shown, whyUnplaced } from '../domain/placing.ts';
import { logged, record, RefusedError } from '../domain/recording.ts';
import { receiptsUnchanged, removedReceipt, restoredReceipts } from '../domain/restoring.ts';
import { isProjectReached, paymentAmong } from '../domain/seen.ts';
import { termsOf, type StoredPayment, type StoredReceipt } from '../domain/stored.ts';
import type { Clock, Opened, PaymentStep, PaymentsFile, PaymentsStore } from './ports.ts';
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

/** A payment as its person opened it, and the projects they see: one of another project is not found for them. */
interface OpenedPayment extends Opened {
  readonly projects: Access['projects'];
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
    const got = imported(doc, plan.items, new Map(plan.projects.map((p) => [p.id, p.name])));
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
  async save(opened: OpenedPayment, received: readonly GanttReceipt[], change: ReceiptChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const { id } = opened;
    const stored = await payments.get(id);
    const { plan } = await plans.last();
    const reached = plan.projects.filter((p) => isProjectReached(opened.projects, p.id));
    const projects = new Set(reached.map((p) => p.id));
    const byKey = new Map(plan.items.map((item) => [item.key, item]));
    if (stored === null || whyUnplaced(stored, projects, byKey) !== null) throw new NotFoundError(id);
    receiptsUnchanged(stored.log, opened.seen, change.action);
    const people = new Set(plan.people.map((p) => p.id));
    const sent = record(stored, received, { change, people, today: clock.today() });
    const keeping = await this.#keeping(stored, { opened, received: sent, step: logged(change, clock.minute()) });
    const saved = await payments.keepReceipts(keeping.opened, keeping.received, keeping.step);
    await plans.reloadPayments();
    return answered(saved, plan, opened.projects);
  }

  /**
   * Change the payment's own terms, or put back those it had before a line of its history, as a new line; one the
   * chart could not place yet takes them too.
   *
   * @throws NotFoundError (also for a payment of a project its person does not see), RefusedError or ConflictError
   * (its message goes to the form).
   */
  async change(opened: OpenedPayment, asked: TermsAsked, change: TermsChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const stored = await payments.get(opened.id);
    if (stored === null || !isProjectReached(opened.projects, stored.project)) throw new NotFoundError(opened.id);
    unchangedSince(stored.log, opened.seen, 'payment');
    const { plan } = await plans.last();
    const reached = plan.projects.filter((p) => isProjectReached(opened.projects, p.id));
    const { terms, summary } = changedTerms(stored, asked, {
      change,
      people: new Set(plan.people.map((p) => p.id)),
      projects: new Map(reached.map((p) => [p.id, p.name])),
      currencies: new Set(Object.keys(plan.finance?.rates ?? {})),
    });
    const entry = logged({ ...change, summary }, clock.minute());
    const saved = await payments.keepTerms(opened, terms, { ...entry, before: termsOf(stored) });
    await plans.reloadPayments();
    return answered(saved, plan, opened.projects);
  }

  /**
   * What to keep for a change sent on the payment as stored: the version it is kept over, the receipts and the step.
   *
   * @remarks
   * A delete's step keeps the receipt it removed. A restore is sent on the version before the delete, and brings back
   * the receipt the delete kept, over the version after it.
   *
   * @throws RefusedError when a restore has nothing to bring back, or not what was sent.
   */
  async #keeping(stored: StoredPayment, sent: Keeping): Promise<Keeping> {
    const { opened, received, step } = sent;
    if (step.action === 'receipt.restore') {
      const removed = (await this.#books.payments.removed(opened.id))[opened.seen] ?? null;
      const back = restoredReceipts(stored.received, received, removed);
      return { opened: { id: opened.id, seen: opened.seen + 1 }, received: back, step };
    }
    const removed = step.action === 'receipt.delete' ? removedReceipt(stored.received, received) : undefined;
    return removed === undefined ? sent : { ...sent, step: { ...step, removed } };
  }
}

/** The saved payment as this plan shows it to one seeing these projects. */
function answered(saved: StoredPayment, { items }: GanttPlan, projects: Access['projects']): GanttPayment {
  const seen = items.filter((item) => isProjectReached(projects, item.project));
  return paymentAmong(
    shown(saved, new Map(items.map((item) => [item.key, item]))),
    projects,
    new Set(seen.map(({ key }) => key)),
  );
}

/** What a payment's save keeps: over which version, the receipts, and the step its log gets. */
interface Keeping {
  readonly opened: Opened;
  readonly received: readonly StoredReceipt[];
  readonly step: PaymentStep;
}
