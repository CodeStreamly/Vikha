// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money: the one-time import of the payments file, recording money received, and procurements and referral fees.
 *
 * @remarks
 * Recording keeps the receipts and the log entry in one transaction, then puts the saved payment into the last plan,
 * so the next page load shows it without pulling the tasks again.
 */
import type { CostChange, GanttCost, GanttPayment, GanttReceipt, PaymentChange } from '@vikha/domain';
import { ConflictError, unchangedSince } from '../domain/conflict.ts';
import { checked, nextId } from '../domain/costs.ts';
import { imported } from '../domain/importing.ts';
import { shown } from '../domain/placing.ts';
import { logged, record, RefusedError } from '../domain/recording.ts';
import { costKept, costShown } from '../domain/stored.ts';
import type { Clock, CostsStore, Opened, PaymentsFile, PaymentsStore } from './ports.ts';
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
    const gaps = got.gaps.filter((gap) => added.includes(gap.split(':')[0] ?? ''));
    return [`added: ${added.join(', ') || 'nothing new'}`, ...gaps];
  }

  /**
   * Record money received on one payment, opened at version `opened.seen` (the length of its log then).
   *
   * @throws NotFoundError, RefusedError or ConflictError (its message goes to the form).
   */
  async save(opened: Opened, received: readonly GanttReceipt[], change: PaymentChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const { id } = opened;
    const stored = await payments.get(id);
    const { plan } = await plans.last();
    const projects = new Set(plan.projects.map((p) => p.id));
    const due = stored?.dueByContract ?? null;
    if (stored === null || due === null || stored.project === null || !projects.has(stored.project)) {
      throw new NotFoundError(id);
    }
    unchangedSince(stored.log, opened.seen, 'payment');
    const people = new Set(plan.people.map((p) => p.id));
    const kept = record(stored, received, { change, people, today: clock.today() });
    const saved = await payments.keepReceipts(opened, kept, logged(change, clock.minute()));
    await plans.reloadPayments();
    return shown(saved, due, new Map(plan.items.map((item) => [item.key, item])));
  }
}

/** Recording procurements and referral fees. */
export class CostsService {
  readonly #store: CostsStore;
  readonly #books: Books;

  /** A service over this store and these books. */
  constructor(store: CostsStore, books: Books) {
    this.#store = store;
    this.#books = books;
  }

  /**
   * Add, change or delete one procurement; returns it as kept, with its log.
   *
   * @remarks
   * For a delete, the one removed, its log ending with the delete. The log sent with the procurement is the one the
   * window was opened with: its length is the version the save is made on.
   *
   * @throws NotFoundError, RefusedError or ConflictError (its message goes to the window).
   */
  async save(cost: GanttCost, change: CostChange): Promise<GanttCost> {
    const { plan } = await this.#books.plans.last();
    const known = {
      people: new Set(plan.people.map((p) => p.id)),
      projects: new Set(plan.projects.map((p) => p.id)),
      payments: new Set((await this.#books.payments.all()).map((p) => p.id)),
    };
    const kept = checked(cost, change, known);
    const held = kept.id;
    if (held !== null && (await this.#store.get(held)) === null) await this.#gone(held);
    const entry = logged(change, this.#books.clock.minute());
    const seen = cost.log.length;
    const saved =
      change.action === 'cost.delete' && held !== null
        ? { ...kept, log: await this.#store.remove({ id: held, seen }, entry) }
        : costShown(
            await this.#store.keep(costKept({ ...kept, id: held ?? nextId(await this.#store.ids()) }), entry, seen),
          );
    await this.#books.plans.reloadPayments();
    return saved;
  }

  /**
   * A procurement not kept: deleted since the window was opened when its id was ever given, else unknown.
   *
   * @throws ConflictError or NotFoundError, always.
   */
  async #gone(id: string): Promise<never> {
    if ((await this.#store.ids()).includes(id)) {
      throw new ConflictError('This procurement was deleted since you opened it. Reload the page.');
    }
    throw new NotFoundError(id);
  }
}
