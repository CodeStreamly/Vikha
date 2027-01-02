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
 * restored only by a person who may do that on them all, and sees those payments.
 *
 * @security every save of a procurement - only by a person who may do it on every project it stands on, as kept and as
 *   sent; one they do not see is answered as one that is not there
 */
import type { CostAction, CostChange, GanttCost, GanttPlan, LogEntry, RoleAct } from '@vikha/domain';
import { ConflictError } from '../domain/conflict.ts';
import { checked, nextId, type Known } from '../domain/costs.ts';
import { OF_COSTS, LackingRightError } from '../domain/needs.ts';
import { changeProblem, logged, RefusedError } from '../domain/recording.ts';
import { COST_STEPS, restorable } from '../domain/restoring.ts';
import type { Rights } from '../domain/rights.ts';
import { OutOfReachError, peopleReached } from '../domain/seen.ts';
import type { Team } from '../domain/team.ts';
import { costAmong, costSightOf, placesOfCost } from '../domain/seenMoney.ts';
import { costKept, costShown, type StoredCost } from '../domain/stored.ts';
import type { Saver } from './author.ts';
import { NotFoundError, type Books } from './money.ts';
import { planToSave } from './planAsked.ts';
import type { CostsStore } from './ports.ts';

/** The books of the procurements, with the people of the workspace itself. */
interface CostBooks extends Books {
  readonly team: { read(): Promise<Team> };
}

/** Who asks: their rights, the project each payment is of, the ids of the payments they see, a project's id now. */
interface Asking {
  readonly rights: Rights;
  readonly paid: ReadonlyMap<string, string | null>;
  readonly told: ReadonlySet<string>;
  readonly projectNow: (kept: string | null) => string | null;
}

/** A procurement as kept, and whether it was deleted. */
interface Held extends StoredCost {
  readonly isDeleted: boolean;
}

/** What each action does to a procurement. */
const DONE: Readonly<Record<CostAction, RoleAct>> = {
  'cost.add': 'create',
  'cost.edit': 'change',
  'cost.delete': 'delete',
  'cost.restore': 'create',
};

/** The projects the kept procurement stands on now. */
function placesNow({ paid, projectNow }: Asking, kept: StoredCost): (string | null)[] {
  return placesOfCost({ project: projectNow(kept.project), ...(kept.payments && { payments: kept.payments }) }, paid);
}

/** Whether somebody sees the procurement as kept: its kind is open on every project it stands on. */
function isSeen(asking: Asking, kept: StoredCost): boolean {
  return placesNow(asking, kept).every((project) => asking.rights.may('costs', 'see', project));
}

/** Whether somebody sees every payment the procurement as kept names. */
function isWhole({ told }: Asking, kept: StoredCost): boolean {
  return (kept.payments ?? []).every((id) => told.has(id));
}

/**
 * Refuses a save of the procurement, as sent and as kept (null: none they see), by one who may not make it.
 *
 * @throws OutOfReachError when it is sent for a project whose procurements they do not see, or the one kept names a
 * payment they do not; LackingRightError when they may not do this on every project it stands on or is to stand on.
 */
function refuseUnlessSaved(
  asking: Asking,
  { sent, held }: { readonly sent: GanttCost; readonly held: Held | null },
  action: CostAction,
): void {
  const { rights, paid, told } = asking;
  const known = new Map([...paid].filter(([id]) => told.has(id)));
  const asked = placesOfCost(sent, known);
  const isOut = asked.some((project) => !rights.may('costs', 'see', project));
  if (isOut || (held !== null && !isWhole(asking, held))) {
    throw new OutOfReachError('this procurement stands on may save it');
  }
  const places = [...asked, ...(held === null ? [] : placesNow(asking, held))];
  if (!places.every((project) => rights.may('costs', DONE[action], project)))
    throw new LackingRightError(OF_COSTS.changed);
}

/** Recording procurements and referral fees. */
export class CostsService {
  readonly #store: CostsStore;
  readonly #books: CostBooks;

  /** A service over this store and these books. */
  constructor(store: CostsStore, books: CostBooks) {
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
   * @throws NotFoundError (also for a procurement its person does not see), RefusedError, ConflictError (its message
   * goes to the window), LackingRightError when they may not do this where it stands or is to stand, or OutOfReachError
   * when it is sent for a project whose procurements they do not see, or is kept with a payment they do not; nothing is
   * written then.
   */
  async save(cost: GanttCost, change: CostChange, maker: Saver): Promise<GanttCost> {
    const { built, saver } = await planToSave(this.#books.plans, maker);
    const { plan } = built;
    const asking = await this.#asking(saver.rights);
    const held = cost.id === null ? null : await this.#held(cost.id, asking);
    refuseUnlessSaved(asking, { sent: cost, held }, change.action);
    if (change.action === 'cost.restore') return this.#shown(await this.#restore(cost, change, { held, plan }), asking);
    const kept = checked(cost, change, await this.#known(plan, asking, held));
    const { id } = kept;
    if (id !== null && held?.isDeleted !== false) this.#gone(id, held);
    const entry = logged(change, this.#books.clock.minute());
    const seen = cost.log.length;
    const saved =
      change.action === 'cost.delete' && id !== null
        ? { ...kept, log: await this.#store.remove({ id, seen }, entry) }
        : await this.#keep(kept, entry, seen);
    await this.#books.plans.reloadPayments();
    return this.#shown(saved, asking);
  }

  /**
   * The procurement of this id as it was removed, its log as it stood before the delete; null when none was, or when its
   * person does not see it or a payment it names.
   */
  async removed(id: string, rights: Rights): Promise<GanttCost | null> {
    const held = await this.#store.deleted(id);
    const asking = await this.#asking(rights);
    if (held === null || !isSeen(asking, held) || !isWhole(asking, held)) return null;
    const project = this.#books.plans.projectNow(held.project);
    return { ...costShown({ ...held, project }), log: held.log.slice(0, -1) };
  }

  /**
   * What the procurement may refer to.
   *
   * @security who a procurement is given to - one of the people its person is sent, or whoever has it already: another
   * is refused as somebody the plan does not have
   */
  async #known(plan: GanttPlan, { rights, told }: Asking, held: Held | null): Promise<Known> {
    const team = new Set((await this.#books.team.read()).members.map(({ id }) => id));
    return {
      people: new Set(plan.people.map(({ id }) => id)),
      owners: new Set([held?.owner ?? null, ...peopleReached(plan, { rights, team }).map(({ id }) => id)]),
      projects: new Set(plan.projects.map(({ id }) => id)),
      payments: told,
    };
  }

  /** The procurement kept with this entry in its log, a new one under the next id. */
  async #keep(cost: GanttCost, entry: LogEntry<CostAction>, seen: number): Promise<GanttCost> {
    const id = cost.id ?? nextId(await this.#store.ids());
    return costShown(await this.#store.keep(costKept({ ...cost, id }), entry, seen));
  }

  /** Who asks, with the project every payment is of now and the ids of those they see. */
  async #asking(rights: Rights): Promise<Asking> {
    const { payments, plans } = this.#books;
    const paid = new Map((await payments.all()).map(({ id, project }) => [id, plans.projectNow(project)]));
    const told = new Set([...paid].filter(([, project]) => rights.may('payments', 'see', project)).map(([id]) => id));
    return { rights, paid, told, projectNow: (kept) => plans.projectNow(kept) };
  }

  /** The procurement kept under this id, deleted or not; null when there is none, or its person does not see it. */
  async #held(id: string, asking: Asking): Promise<Held | null> {
    const live = await this.#store.get(id);
    const kept = live ?? (await this.#store.deleted(id));
    return kept === null || !isSeen(asking, kept) ? null : { ...kept, isDeleted: live === null };
  }

  /** The procurement as kept, as its person may read it. */
  #shown(cost: GanttCost, { rights, told }: Asking): GanttCost {
    return costAmong(cost, costSightOf(rights), told);
  }

  /**
   * Bring back a deleted procurement as it was kept, with its id and its whole log; the one sent names it and carries
   * the log it had before the delete.
   *
   * @throws RefusedError when it was not deleted or was already restored, or the author is not of the plan;
   * NotFoundError when no procurement they see had this id; ConflictError when it changed after the delete.
   */
  async #restore(
    cost: GanttCost,
    change: CostChange,
    { held, plan }: { readonly held: Held | null; readonly plan: GanttPlan },
  ): Promise<GanttCost> {
    const { plans, clock } = this.#books;
    const problem = changeProblem(change, new Set(plan.people.map((p) => p.id)));
    if (problem !== null) throw new RefusedError(problem);
    const id = cost.id;
    if (id === null) throw new RefusedError('which procurement: a restore needs its id');
    if (held === null) throw new NotFoundError(id);
    const seen = cost.log.length;
    restorable(held.log, seen, COST_STEPS);
    const kept = await this.#store.restore({ id, seen: seen + 1 }, logged(change, clock.minute()));
    await plans.reloadPayments();
    return costShown({ ...kept, project: plans.projectNow(kept.project) });
  }

  /**
   * A procurement not kept: deleted since the window was opened when its person sees the one deleted, else unknown.
   *
   * @throws ConflictError or NotFoundError, always.
   */
  #gone(id: string, held: Held | null): never {
    if (held !== null) {
      throw new ConflictError('This procurement was deleted since you opened it. Reload the page.');
    }
    throw new NotFoundError(id);
  }
}
