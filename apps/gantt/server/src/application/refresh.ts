// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Building the plan: pull the task source if asked, read every other source, join them; one build at a time.
 *
 * @remarks
 * Payments, procurements and fees come from our database; a receipt or a procurement saved puts them into the last
 * plan again without pulling the tasks. A source other than the task source that cannot be read does not cost the
 * plan: the plan is built without it and the reason is listed in `notes`. The task source failing on a pull is an error: the caller keeps the last
 * plan and the page says the refresh failed.
 */
import type { GanttPlan } from '@vikha/domain';
import { PAYMENTS_NOTE, place } from '../domain/placing.ts';
import { buildPlan } from '../domain/plan.ts';
import type { Built } from '../domain/seen.ts';
import { costShown } from '../domain/stored.ts';
import { TIME_OFF_NOTE, type TimeOff } from '../domain/timeOff.ts';
import type { Clock, CostsStore, PaymentsStore, Priorities, TaskSource, TeamSource, TimeOffCalendar } from './ports.ts';
import { Serial } from '@vikha/domain';

/** Where the plan comes from: the tasks, the team, our database, the clock, and the sources it can do without. */
export interface PlanSources {
  readonly tasks: TaskSource;
  readonly team: TeamSource;
  readonly payments: PaymentsStore;
  readonly clock: Clock;
  readonly priorities?: Priorities | null;
  readonly calendar?: TimeOffCalendar | null;
  readonly costs?: CostsStore | null;
  readonly taskUrlBase?: string;
  /** Tells whoever follows the workspace that its tasks were pulled again. */
  readonly tell?: () => Promise<void>;
}

/** The message of anything thrown, as Python's `str(exc)` gives it. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The plan as last built and the way to build it again. */
export class PlanService {
  readonly #src: PlanSources;
  #priorities: Record<string, number> = {};
  #last: Built | null = null;
  readonly #line = new Serial();
  #opening: () => Promise<void> = () => Promise.resolve();

  /** A service over these sources; nothing is read yet. */
  constructor(sources: PlanSources) {
    this.#src = sources;
  }

  /**
   * Run this before each read of the plan, outside the one build at a time: a demo caught up to today
   * (`workspace.ts`).
   */
  openWith(opening: () => Promise<void>): void {
    this.#opening = opening;
  }

  /** The plan as last built, with the database's payments as they are now; built from the cache the first time. */
  async last(): Promise<Built> {
    await this.#opening();
    return this.#line.run(async () => {
      this.#last = this.#last === null ? await this.#build(false) : await this.#repaid(this.#last);
      return this.#last;
    });
  }

  /** Pull the task source and build again, then tell whoever follows the workspace. */
  async refresh(): Promise<Built> {
    await this.#opening();
    return this.#line.run(async () => {
      this.#last = await this.#build(true);
      await this.#src.tell?.();
      return this.#last;
    });
  }

  /** Put the database's payments and procurements into the last plan again. */
  reloadPayments(): Promise<void> {
    return this.#line.run(async () => {
      if (this.#last !== null) this.#last = await this.#repaid(this.#last);
    });
  }

  /** When the task source was last pulled. */
  pulledAt(): Promise<string> {
    return this.#src.tasks.pulledAt();
  }

  /** The built plan with the payments read again. */
  async #repaid(built: Built): Promise<Built> {
    const notes = built.notes.filter((note) => !note.startsWith(PAYMENTS_NOTE));
    const attached = await this.#attach(built.plan);
    return { plan: attached.plan, notes: [...notes, ...attached.notes] };
  }

  /** The priorities read again, or a note why not. */
  async #readPriorities(notes: string[]): Promise<void> {
    const { priorities } = this.#src;
    if (priorities === null || priorities === undefined) return;
    try {
      this.#priorities = await priorities.read();
    } catch (error) {
      notes.push(`Priorities not read: ${messageOf(error)}`);
    }
  }

  /** The calendar's events, or none and a note why not. */
  async #events(notes: string[]): Promise<TimeOff[]> {
    const { calendar } = this.#src;
    if (calendar === null || calendar === undefined) return [];
    try {
      return await calendar.events();
    } catch (error) {
      notes.push(`${TIME_OFF_NOTE}${messageOf(error)}`);
      return [];
    }
  }

  /** The plan from every source, pulling the tasks first when asked. */
  async #build(pull: boolean): Promise<Built> {
    const notes: string[] = [];
    if (pull) {
      await this.#src.tasks.pull();
      await this.#readPriorities(notes);
    }
    const timeOff = await this.#events(notes);
    const { tasks, team, clock } = this.#src;
    const plan = buildPlan({
      tasks: await tasks.tasks(),
      team: await team.read(),
      timeOff,
      priorities: this.#priorities,
      today: clock.today(),
      asOf: await tasks.pulledAt(),
      taskUrlBase: this.#src.taskUrlBase ?? '',
    });
    const attached = await this.#attach(plan);
    return { plan: attached.plan, notes: [...notes, ...attached.notes] };
  }

  /** The plan with the database's payments, procurements and fees, and the notes about them. */
  async #attach(built: GanttPlan): Promise<Built> {
    const { costs: store, payments } = this.#src;
    const plan: GanttPlan = { ...built };
    delete plan.costs;
    delete plan.payments;
    delete plan.unplaced;
    delete plan.finance;
    delete plan.paymentsAsOf;
    if (store) plan.costs = (await store.all()).map(costShown);
    const finance = await payments.finance();
    if (finance === null) return { plan, notes: [`${PAYMENTS_NOTE}none imported yet; the chart shows no payments`] };
    const stored = await payments.all();
    const got = place(stored, finance, plan);
    const told = new Set([...got.payments, ...got.unplaced].map(({ id }) => id));
    const logs = stored.flatMap(({ id, log }) => (told.has(id) ? log : []));
    const stamps = [finance.since, ...logs.map(({ at }) => at)];
    const asOf = stamps.reduce((a, b) => (b > a ? b : a));
    const withPayments: GanttPlan = { ...plan, payments: got.payments, finance: got.finance, paymentsAsOf: asOf };
    if (got.unplaced.length > 0) withPayments.unplaced = got.unplaced;
    return { plan: withPayments, notes: got.gaps.map((gap) => `${PAYMENTS_NOTE}${gap}`) };
  }
}
