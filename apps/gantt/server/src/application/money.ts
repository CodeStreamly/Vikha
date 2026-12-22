// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money: the one-time import of the payments file, recording money received, and procurements and referral fees.
 *
 * @remarks
 * Recording keeps the receipts and the log entry in one transaction, then puts the saved payment into the last plan,
 * so the next page load shows it without pulling the tasks again. A deleted receipt or procurement is kept, so the
 * «Undo» that follows a delete brings it back (`domain/restoring.ts`).
 */
import type {
  Access,
  CostAction,
  CostChange,
  GanttCost,
  GanttPayment,
  GanttPlan,
  GanttReceipt,
  LogEntry,
  PaymentChange,
} from '@vikha/domain';
import { ConflictError } from '../domain/conflict.ts';
import { checked, nextId } from '../domain/costs.ts';
import { imported } from '../domain/importing.ts';
import { shown } from '../domain/placing.ts';
import { changeProblem, logged, record, RefusedError } from '../domain/recording.ts';
import { COST_STEPS, receiptsUnchanged, removedReceipt, restorable, restoredReceipts } from '../domain/restoring.ts';
import { costAmong, isProjectReached, OutOfReachError } from '../domain/seen.ts';
import { costKept, costShown, type StoredPayment, type StoredReceipt } from '../domain/stored.ts';
import type { Clock, CostsStore, Opened, PaymentStep, PaymentsFile, PaymentsStore } from './ports.ts';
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
    const gaps = got.gaps.filter((gap) => added.includes(gap.split(':')[0] ?? ''));
    return [`added: ${added.join(', ') || 'nothing new'}`, ...gaps];
  }

  /**
   * Record money received on one payment, opened at version `opened.seen` (the length of its log then).
   *
   * @throws NotFoundError (also for a payment of a project its person does not see), RefusedError or ConflictError
   * (its message goes to the form).
   */
  async save(opened: OpenedPayment, received: readonly GanttReceipt[], change: PaymentChange): Promise<GanttPayment> {
    const { payments, plans, clock } = this.#books;
    const { id } = opened;
    const stored = await payments.get(id);
    const { plan } = await plans.last();
    const reached = plan.projects.filter((p) => isProjectReached(opened.projects, p.id));
    const projects = new Set(reached.map((p) => p.id));
    const due = stored?.dueByContract ?? null;
    if (stored === null || due === null || stored.project === null || !projects.has(stored.project)) {
      throw new NotFoundError(id);
    }
    receiptsUnchanged(stored.log, opened.seen, change.action);
    const people = new Set(plan.people.map((p) => p.id));
    const sent = record(stored, received, { change, people, today: clock.today() });
    const keeping = await this.#keeping(stored, { opened, received: sent, step: logged(change, clock.minute()) });
    const saved = await payments.keepReceipts(keeping.opened, keeping.received, keeping.step);
    await plans.reloadPayments();
    const items = plan.items.filter((item) => isProjectReached(opened.projects, item.project));
    return shown(saved, due, new Map(items.map((item) => [item.key, item])));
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

/** What a payment's save keeps: over which version, the receipts, and the step its log gets. */
interface Keeping {
  readonly opened: Opened;
  readonly received: readonly StoredReceipt[];
  readonly step: PaymentStep;
}

/** The fee naming also the payments it is held with that are not among those seen; anything else as it is. */
function withPayments(cost: GanttCost, held: readonly string[] | undefined, seen: ReadonlySet<string>): GanttCost {
  if (cost.payments === undefined || held === undefined) return cost;
  return { ...cost, payments: [...cost.payments, ...held.filter((id) => !seen.has(id))] };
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
   * Add, change or delete one procurement; returns it as kept, with its log and the payments its person sees.
   *
   * @remarks
   * For a delete, the one removed, its log ending with the delete. The log sent with the procurement is the one the
   * window was opened with: its length is the version the save is made on. The payments a fee names that its person
   * does not see stay on it.
   *
   * @throws NotFoundError, RefusedError, ConflictError (its message goes to the window), or OutOfReachError when the
   * procurement, as sent or as kept, is of a project out of those its person sees.
   */
  async save(cost: GanttCost, change: CostChange, projects: Access['projects']): Promise<GanttCost> {
    await this.#reached(cost, projects);
    const { plan } = await this.#books.plans.last();
    const payments = await this.#paymentsSeen(plan, projects);
    if (change.action === 'cost.restore') return costAmong(await this.#restore(cost, change), payments);
    const known = {
      people: new Set(plan.people.map((p) => p.id)),
      projects: new Set(plan.projects.map((p) => p.id)),
      payments,
    };
    const kept = checked(cost, change, known);
    const { id } = kept;
    const held = id === null ? null : ((await this.#store.get(id)) ?? (await this.#gone(id)));
    const entry = logged(change, this.#books.clock.minute());
    const seen = cost.log.length;
    const saved =
      change.action === 'cost.delete' && id !== null
        ? { ...kept, log: await this.#store.remove({ id, seen }, entry) }
        : await this.#keep(withPayments(kept, held?.payments, payments), entry, seen);
    await this.#books.plans.reloadPayments();
    return costAmong(saved, payments);
  }

  /** The procurement kept with this entry in its log, a new one under the next id. */
  async #keep(cost: GanttCost, entry: LogEntry<CostAction>, seen: number): Promise<GanttCost> {
    const id = cost.id ?? nextId(await this.#store.ids());
    return costShown(await this.#store.keep(costKept({ ...cost, id }), entry, seen));
  }

  /** The payments one seeing these projects sees: every one held, or those the chart draws in their projects. */
  async #paymentsSeen(plan: GanttPlan, projects: Access['projects']): Promise<Set<string>> {
    const all = projects === 'all' ? await this.#books.payments.all() : (plan.payments ?? []);
    return new Set(all.filter(({ project }) => isProjectReached(projects, project)).map(({ id }) => id));
  }

  /**
   * Bring back a deleted procurement as it was kept, with its id and its whole log; the one sent names it and carries
   * the log it had before the delete.
   *
   * @throws RefusedError when it was not deleted or was already restored, or the author is not of the plan;
   * NotFoundError when no procurement had this id; ConflictError when it changed after the delete.
   */
  async #restore(cost: GanttCost, change: CostChange): Promise<GanttCost> {
    const { plans, clock } = this.#books;
    const problem = changeProblem(change, new Set((await plans.last()).plan.people.map((p) => p.id)));
    if (problem !== null) throw new RefusedError(problem);
    const id = cost.id;
    if (id === null) throw new RefusedError('which procurement: a restore needs its id');
    const held = (await this.#store.deleted(id)) ?? (await this.#store.get(id));
    if (held === null) throw new NotFoundError(id);
    const seen = cost.log.length;
    restorable(held.log, seen, COST_STEPS);
    const kept = await this.#store.restore({ id, seen: seen + 1 }, logged(change, clock.minute()));
    await plans.reloadPayments();
    return costShown(kept);
  }

  /**
   * The procurement checked against the projects its person sees, as sent and as kept (deleted or not).
   *
   * @throws OutOfReachError when either is of a project out of them.
   */
  async #reached(cost: GanttCost, projects: Access['projects']): Promise<void> {
    const kept = cost.id === null ? null : ((await this.#store.get(cost.id)) ?? (await this.#store.deleted(cost.id)));
    const touched = kept === null ? [cost.project] : [cost.project, kept.project];
    if (!touched.every((project) => isProjectReached(projects, project))) throw new OutOfReachError();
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
