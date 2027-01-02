// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What every save of the tasks kept in Vikha shares: who asks, the line of the plan a save waits in, and the plan as the
 * one asking sees it once it has come.
 *
 * @security every task asked for - one the person asking does not see on their plan is told as one there is none of
 */
import type { GanttItem, GanttPlan } from '@vikha/domain';
import { savingOver, viewingOver, type Saving } from '../domain/savingOver.ts';
import { planSeen, type Viewer } from '../domain/seen.ts';
import type { KeysBeside } from '../domain/taskNumbers.ts';
import { TaskChangedError, TaskMovedOnError, TaskUnseenError } from '../domain/taskRefusals.ts';
import { itemCalled } from '../domain/taskSaid.ts';
import type { HeldStill } from './author.ts';
import { NotFoundError } from './money.ts';
import type { Clock, OwnTasksStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/**
 * What the tasks are kept with: their store, the plan they are drawn on, the clock, and what their keys are made
 * beside.
 */
export interface TaskBooks {
  readonly store: OwnTasksStore;
  readonly plans: PlanService;
  readonly clock: Clock;
  readonly keys: () => Promise<KeysBeside>;
}

/** Who reads a task: what they see of the plan, and what they see of it once it had to be waited for. */
export interface TaskReader {
  readonly viewer: Viewer;
  /**
   * What they see once a wait is over.
   *
   * @throws NoLongerInError when they are let in no more by then.
   */
  readonly again: () => Promise<Viewer>;
}

/** Who asks: what they see of the plan, and the person of it a change of theirs is recorded by. */
export interface TaskAsker extends TaskReader {
  /** Null when the plan names them nowhere. */
  readonly by: string | null;
  readonly heldStill: HeldStill;
  /** The agent that asks for that person; absent when the person does. */
  readonly agent?: string;
}

/** The task of this plan called so; throws NotFoundError when it holds none. */
export function taskSeen({ items }: GanttPlan, said: string): GanttItem {
  const item = itemCalled(items, said);
  if (item === undefined) throw new NotFoundError(said);
  return item;
}

/** The saves of the tasks over these books. */
export class TaskSaves {
  readonly #books: TaskBooks;

  /** The saves over these books. */
  constructor(books: TaskBooks) {
    this.#books = books;
  }

  /**
   * The plan as the one asking sees it once it has come: by what they see then, when it had to be waited for.
   *
   * @throws what asking again throws.
   */
  async seen({ viewer, again }: TaskReader): Promise<GanttPlan> {
    let seeing = viewer;
    const { plan } = await this.#books.plans.last(async () => {
      seeing = await again();
    });
    return planSeen(plan, viewingOver(plan, seeing));
  }

  /**
   * What the save answers, written in the line of the plan over the plan at hand there; what refuses it said as the one
   * asking is told it.
   *
   * @remarks
   * The plan is read before the line too, so that what other servers saved is on the one at hand.
   */
  async kept<Kept>(asker: TaskAsker, save: (saving: Saving) => Promise<Kept>): Promise<Kept> {
    const { plans, clock } = this.#books;
    await plans.last();
    try {
      return await plans.rebuiltAfter(
        async (atHand) => save(savingOver(await atHand(), asker, clock.minute())),
        asker.heldStill,
      );
    } catch (error: unknown) {
      if (error instanceof TaskUnseenError) throw new NotFoundError(error.asked);
      if (error instanceof TaskMovedOnError) throw new TaskChangedError(taskSeen(await this.seen(asker), error.key));
      throw error;
    }
  }
}
