// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording procurements and referral fees.
 *
 * @remarks
 * A save puts the procurement into the last plan too, so the next page load shows it without pulling the tasks again.
 * A deleted procurement is kept, so the «Undo» that follows a delete brings it back (`domain/restoring.ts`).
 *
 * A fee stands on the project it is filed under and on that of every payment it is paid for: it is changed, deleted and
 * restored only by a person who sees them all.
 *
 * @security every save of a procurement - only by a person who sees every project it stands on, as kept and as sent
 */
import type { Access, CostAction, CostChange, GanttCost, GanttPlan, LogEntry } from '@vikha/domain';
import { ConflictError } from '../domain/conflict.ts';
import { checked, nextId } from '../domain/costs.ts';
import { changeProblem, logged, RefusedError } from '../domain/recording.ts';
import { COST_STEPS, restorable } from '../domain/restoring.ts';
import { costAmong, isProjectReached, OutOfReachError } from '../domain/seen.ts';
import { costKept, costShown, type StoredCost } from '../domain/stored.ts';
import { NotFoundError, type Books } from './money.ts';
import type { CostsStore } from './ports.ts';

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
   * Add, change, delete or restore one procurement; returns it as kept, with its log as its person may read it.
   *
   * @remarks
   * For a delete, the one removed, its log ending with the delete. The log sent with the procurement is the one the
   * window was opened with: its length is the version the save is made on.
   *
   * @throws NotFoundError, RefusedError, ConflictError (its message goes to the window), or OutOfReachError when the
   * procurement, as sent or as kept, is of a project out of those its person sees, or is kept with a payment they do
   * not see; nothing is written then.
   */
  async save(cost: GanttCost, change: CostChange, projects: Access['projects']): Promise<GanttCost> {
    const { plan } = await this.#books.plans.last();
    const payments = await this.#paymentsSeen(plan, projects);
    await this.#reached(cost, projects, payments);
    if (change.action === 'cost.restore') return costAmong(await this.#restore(cost, change), projects, payments);
    const known = {
      people: new Set(plan.people.map((p) => p.id)),
      projects: new Set(plan.projects.map((p) => p.id)),
      payments,
    };
    const kept = checked(cost, change, known);
    const { id } = kept;
    if (id !== null && (await this.#store.get(id)) === null) await this.#gone(id);
    const entry = logged(change, this.#books.clock.minute());
    const seen = cost.log.length;
    const saved =
      change.action === 'cost.delete' && id !== null
        ? { ...kept, log: await this.#store.remove({ id, seen }, entry) }
        : await this.#keep(kept, entry, seen);
    await this.#books.plans.reloadPayments();
    return costAmong(saved, projects, payments);
  }

  /**
   * The procurement of this id as it was removed, its log as it stood before the delete; null when none was, or when it
   * stands on a project or a payment its person does not see.
   */
  async removed(id: string, projects: Access['projects']): Promise<GanttCost | null> {
    const held = await this.#store.deleted(id);
    if (held === null) return null;
    const { plan } = await this.#books.plans.last();
    if (!this.#isInReach(held, projects, await this.#paymentsSeen(plan, projects))) return null;
    const project = this.#books.plans.projectNow(held.project);
    return { ...costShown({ ...held, project }), log: held.log.slice(0, -1) };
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
    return costShown({ ...kept, project: plans.projectNow(kept.project) });
  }

  /**
   * The procurement, as sent and as kept (deleted or not), checked against the projects and payments its person sees.
   *
   * @throws OutOfReachError when either is of a project out of them, or the one kept names a payment out of them.
   */
  async #reached(cost: GanttCost, projects: Access['projects'], payments: ReadonlySet<string>): Promise<void> {
    const kept = cost.id === null ? null : ((await this.#store.get(cost.id)) ?? (await this.#store.deleted(cost.id)));
    if (!isProjectReached(projects, cost.project) || (kept !== null && !this.#isInReach(kept, projects, payments))) {
      throw new OutOfReachError('this procurement stands on may save it');
    }
  }

  /** Whether the procurement as kept stands only on projects and payments its person sees. */
  #isInReach(kept: StoredCost, projects: Access['projects'], payments: ReadonlySet<string>): boolean {
    if (!isProjectReached(projects, this.#books.plans.projectNow(kept.project))) return false;
    return kept.payments?.every((id) => payments.has(id)) ?? true;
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
