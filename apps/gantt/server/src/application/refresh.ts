// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Building the plan: pull the task source if asked, read every other source, join them; one build at a time.
 *
 * @remarks
 * Payments, procurements and fees come from our database; a receipt or a procurement saved puts them into the last
 * plan again without pulling the tasks. A source other than the task source that cannot be read does not cost the
 * plan: the plan is built without it and the reason is listed in `notes`. The task source failing on a pull is an error: the caller keeps the last
 * plan and the page says the refresh failed; why it failed is on the plan (`sync`) until a pull works again.
 */
import type { GanttPlan } from '@vikha/domain';
import { PAYMENTS_NOTE, place } from '../domain/placing.ts';
import { buildPlan } from '../domain/plan.ts';
import { projectNow, type KnownProject } from '../domain/projects.ts';
import type { Built } from '../domain/seen.ts';
import { pullFailureWords, type PullFailure } from '../domain/pullFailure.ts';
import { costShown, paymentMoved } from '../domain/stored.ts';
import { TIME_OFF_NOTE, type TimeOff } from '../domain/timeOff.ts';
import type {
  Clock,
  CostsStore,
  PaymentsStore,
  Priorities,
  ProjectsStore,
  TaskSource,
  TeamSource,
  TimeOffCalendar,
} from './ports.ts';
import { projectsLearned } from './projects.ts';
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
  /** The projects known by their source's ids; without it a project is its name. */
  readonly projects?: ProjectsStore | null;
  readonly taskUrlBase?: string;
  /** Tells whoever follows the workspace that its tasks were pulled again. */
  readonly tell?: () => Promise<void>;
}

/** The message of anything thrown, as Python's `str(exc)` gives it. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The days away as last read, and what could not be read beside the tasks then. */
interface Away {
  readonly timeOff: readonly TimeOff[];
  readonly notes: readonly string[];
}

/** A plan as built, with what it takes to draw it again without reading its sources: the days away and the zone. */
interface Drawn extends Built {
  readonly away: Away;
  /** The time zone the plan's times are in. */
  readonly timezone: string;
}

/** The plan as last built and the way to build it again. */
export class PlanService {
  readonly #src: PlanSources;
  #priorities: Record<string, number> = {};
  #known: readonly KnownProject[] = [];
  #last: Drawn | null = null;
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
      return this.#synced(this.#last);
    });
  }

  /**
   * Pull the task source and build again, then tell whoever follows the workspace; a pull that fails for another
   * reason than the one before tells them too.
   *
   * @throws an Error saying why the source could not be read in Vikha's own words, its `cause` what the source said.
   */
  async refresh(): Promise<Built> {
    await this.#opening();
    return this.#line.run(async () => {
      const before = await this.#failure();
      try {
        this.#last = await this.#build(true);
      } catch (error) {
        const failure = await this.#failure();
        if (failure !== before) await this.#src.tell?.();
        throw failure === null ? error : new Error(pullFailureWords(failure), { cause: error });
      }
      await this.#src.tell?.();
      return this.#synced(this.#last);
    });
  }

  /** Put the database's payments and procurements into the last plan again. */
  reloadPayments(): Promise<void> {
    return this.#line.run(async () => {
      if (this.#last !== null) this.#last = await this.#repaid(this.#last);
    });
  }

  /**
   * Save a change of the projects, then build the last plan, if there is one, again from the tasks as last pulled; what
   * the save answers.
   *
   * @remarks
   * Whoever reads the plan meanwhile waits for it, so nobody told of the change is given the plan from before it.
   */
  rebuiltAfter<T>(save: () => Promise<T>): Promise<T> {
    return this.#line.run(async () => {
      const saved = await save();
      if (this.#last !== null) this.#last = await this.#drawn(this.#last.away);
      return saved;
    });
  }

  /** When the task source was last pulled. */
  pulledAt(): Promise<string> {
    return this.#src.tasks.pulledAt();
  }

  /** Why the last pull failed; null when it did not. */
  async #failure(): Promise<PullFailure | null> {
    return (await this.#src.tasks.pullState())?.failure ?? null;
  }

  /** The built plan saying how the pulls go, where there is a task source to pull. */
  async #synced({ plan, notes, timezone }: Drawn): Promise<Built> {
    const state = await this.#src.tasks.pullState();
    if (state === null) return { plan, notes };
    const error = state.failure === null ? {} : { error: pullFailureWords(state.failure) };
    return { plan: { ...plan, sync: { timezone, ...error } }, notes };
  }

  /** The project of the last plan a record kept under this one is of now: itself, or the one that had its name. */
  projectNow(kept: string | null): string | null {
    return projectNow(this.#known, kept);
  }

  /** The built plan with the payments read again. */
  async #repaid(built: Drawn): Promise<Drawn> {
    const notes = built.notes.filter((note) => !note.startsWith(PAYMENTS_NOTE));
    const attached = await this.#attach(built.plan);
    return { ...built, plan: attached.plan, notes: [...notes, ...attached.notes] };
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
  async #events(): Promise<Away> {
    const { calendar } = this.#src;
    if (calendar === null || calendar === undefined) return { timeOff: [], notes: [] };
    try {
      return { timeOff: await calendar.events(), notes: [] };
    } catch (error) {
      return { timeOff: [], notes: [`${TIME_OFF_NOTE}${messageOf(error)}`] };
    }
  }

  /** The plan from every source, pulling the tasks first when asked. */
  async #build(pull: boolean): Promise<Drawn> {
    const notes: string[] = [];
    if (pull) {
      await this.#src.tasks.pull();
      await this.#readPriorities(notes);
    }
    const away = await this.#events();
    return this.#drawn({ timeOff: away.timeOff, notes: [...notes, ...away.notes] });
  }

  /** The plan from the tasks as last pulled, the projects as known now, and these days away. */
  async #drawn(away: Away): Promise<Drawn> {
    const { tasks: source, team: people, clock, projects } = this.#src;
    const tasks = await source.tasks();
    this.#known = projects ? await projectsLearned(projects, tasks, clock.today()) : [];
    const team = await people.read();
    const plan = buildPlan({
      tasks,
      known: this.#known,
      team,
      timeOff: away.timeOff,
      priorities: this.#priorities,
      today: clock.today(),
      asOf: await source.pulledAt(),
      taskUrlBase: this.#src.taskUrlBase ?? '',
    });
    const attached = await this.#attach(plan);
    return { plan: attached.plan, notes: [...away.notes, ...attached.notes], away, timezone: team.timezone };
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
    const now = (kept: string | null): string | null => this.projectNow(kept);
    if (store) plan.costs = (await store.all()).map((cost) => costShown({ ...cost, project: now(cost.project) }));
    const finance = await payments.finance();
    if (finance === null) return { plan, notes: [`${PAYMENTS_NOTE}none imported yet; the chart shows no payments`] };
    const stored = (await payments.all()).map((payment) => paymentMoved(payment, now));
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
