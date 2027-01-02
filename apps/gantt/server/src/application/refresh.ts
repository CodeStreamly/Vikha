// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Building the plan: pull the task source if asked, read every other source, join them; one build at a time.
 *
 * @remarks
 * Payments, procurements, fees, what was decided about the problems and what people chose to be known by come from our
 * database; one saved puts them into the last plan again without pulling the tasks. The task source failing on a pull is
 * an error: the caller keeps the last plan and the page says the refresh failed; why it failed is on the plan (`sync`)
 * until a pull works again. What another server pulled or saved is drawn at the next read (`planDrawing.ts` draws).
 */
import type { GanttPlan, PullFailure } from '@vikha/domain';
import type { PlanGround } from '../domain/rights.ts';
import type { Built } from '../domain/seen.ts';
import { pullFailureWords } from '../domain/pullFailure.ts';
import { filled } from '../domain/values.ts';
import type { HeldStill } from './author.ts';
import type { CalendarState } from './calendarExchange.ts';
import { Serial, SharedStep } from '@vikha/domain';
import { keysNow } from '../domain/keysNow.ts';
import { idsKeptUnder, type CalledNow } from '../domain/stored.ts';
import { PlanDrawing, type Drawn } from './planDrawing.ts';
import { NotConnectedError } from './ports.ts';
import type { PlanSources } from './planSources.ts';

/** The message of anything thrown, as Python's `str(exc)` gives it. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Gives a save in the line the plan at hand; nothing is waited for. */
export type PlanAtHand = () => Promise<GanttPlan>;

/** The plan as last built and the way to build it again. */
export class PlanService {
  readonly #src: PlanSources;
  readonly #drawing: PlanDrawing;
  #last: Drawn | null = null;
  readonly #line = new Serial();
  readonly #pull = new SharedStep(this.#line, () => this.#changing(() => this.#pulled()));
  #opening: () => Promise<void> = () => Promise.resolve();
  /** The mark of the pull or save the line ended last: a new one each time. */
  #ended: object = {};

  /** A service over these sources; nothing is read yet. */
  constructor(sources: PlanSources) {
    this.#src = sources;
    this.#drawing = new PlanDrawing(sources);
  }

  /**
   * Run this before each read of the plan, outside the one build at a time: a demo caught up to today
   * (`workspace.ts`).
   */
  openWith(opening: () => Promise<void>): void {
    this.#opening = opening;
  }

  /**
   * The plan as last built, with what any server pulled and saved last and the payments as they are now; built from the
   * cache the first time.
   *
   * @remarks
   * `waited` runs once the plan has come, outside the line, when a pull or a save had to end before it.
   */
  async last(waited?: () => Promise<void>): Promise<Built> {
    const ended = this.#ended;
    const built = await this.#opened(async () => this.#synced(await this.#current()));
    if (ended !== this.#ended) await waited?.();
    return built;
  }

  /**
   * The projects, people and tasks of the plan as last built, with what any server pulled and saved last, whatever its
   * payments are by now; built the first time.
   */
  ground(): Promise<PlanGround> {
    return this.#opened(async () => (await this.#now((held) => this.#drawing.standing(held))).plan);
  }

  /** The last plan with the payments as they are now. */
  #current(): Promise<Drawn> {
    return this.#now((held) => this.#drawing.current(held));
  }

  /** What this reads of the plan, in its turn, once what runs before each read has. */
  async #opened<Read>(read: () => Promise<Read>): Promise<Read> {
    await this.#opening();
    return this.#line.run(read);
  }

  /** What this changes of the plan's sources, in its turn; whoever stood behind it is known to have waited. */
  async #changing<T>(step: () => Promise<T>): Promise<T> {
    try {
      return await step();
    } finally {
      this.#ended = {};
    }
  }

  /** The last plan as `again` draws it by now; built from the cache the first time. */
  async #now(again: (held: Drawn) => Promise<Drawn>): Promise<Drawn> {
    return (this.#last = await (this.#last === null ? this.#drawing.build(false) : again(this.#last)));
  }

  /**
   * Pull the task source and build again, once for all who ask before the pull begins, then tell whoever follows the
   * workspace; a pull that fails for another reason than the one before tells them too.
   *
   * @remarks
   * With no tracker connected the team's calendar is still read, and the last plan is drawn with it.
   *
   * @throws an Error saying why the source could not be read in Vikha's own words, its `cause` what the source said.
   */
  async refresh(): Promise<Built> {
    await this.#opening();
    return this.#pull.ask();
  }

  /** The pull of `refresh`, in its turn. */
  async #pulled(): Promise<Built> {
    const before = await this.#failure();
    try {
      this.#last = await this.#drawing.build(true);
    } catch (error) {
      if (error instanceof NotConnectedError) await this.#calendarRead();
      const failure = await this.#failure();
      if (failure !== before) await this.#src.tell?.();
      throw failure === null ? error : new Error(pullFailureWords(failure), { cause: error });
    }
    await this.#src.tell?.();
    return this.#synced(this.#last);
  }

  /** Where there is no tracker to pull: the team's calendar read again, if there is one, and the plan drawn with it. */
  async #calendarRead(): Promise<void> {
    if (this.#drawing.calendar !== null) this.#last = await this.#drawing.build(false);
  }

  /**
   * Save a change of what the plan is drawn from, its maker's rights made sure of right before it, then build the last
   * plan, if there is one, again from the tasks as last pulled; what the save answers.
   *
   * @remarks
   * The save is handed the plan at hand, over which those rights were made sure of. Whoever reads the plan meanwhile waits for it, so nobody told of the change is given the plan from before it.
   *
   * @throws what `heldStill` throws, nothing saved.
   */
  rebuiltAfter<T>(save: (atHand: PlanAtHand) => Promise<T>, heldStill: HeldStill): Promise<T> {
    return this.#line.run(() =>
      this.#changing(async () => {
        const atHand: PlanAtHand = async () => (this.#last ?? (await this.#current())).plan;
        await heldStill(atHand);
        const [saved, held] = [await save(atHand), this.#last];
        if (held !== null) await this.#drawnAfterSave(this.#drawing.anew(held.away));
        return saved;
      }),
    );
  }

  /**
   * Hold the plan as it is drawn again after a save that was kept.
   *
   * @remarks
   * A drawing that fails is reported and costs the save nothing. The last plan stays as it was: the save moved the
   * number of changes, so the next read draws it again.
   */
  async #drawnAfterSave(again: Promise<Drawn>): Promise<void> {
    try {
      this.#last = await again;
    } catch (error: unknown) {
      this.#src.reporter.report(error, { action: 'draw the plan again after a save' });
    }
  }

  /**
   * The same for a save that names a project: it is handed the project ids payments and procurements, deleted ones
   * included, are kept under, as they are kept, read right before it.
   */
  rebuiltAfterNaming<T>(save: (keptUnder: ReadonlySet<string>) => Promise<T>, heldStill: HeldStill): Promise<T> {
    return this.rebuiltAfter(async () => {
      const { payments, costs } = this.#src;
      return save(idsKeptUnder(await payments.all(), (await costs?.projectIds()) ?? []));
    }, heldStill);
  }

  /** Put the database's payments and procurements, just saved, into the last plan again. */
  reloadPayments(): Promise<void> {
    return this.#line.run(() =>
      this.#changing(async () => {
        if (this.#last !== null) await this.#drawnAfterSave(this.#drawing.current(this.#last));
      }),
    );
  }

  /** The people of the plan as the tracker and the team name them, whatever they chose to be known by. */
  namedPeople(): Promise<GanttPlan['people']> {
    return this.#opened(async () => (await this.#current()).named);
  }

  /** How the exchange with the team's calendar stands; null without one. */
  async calendarState(): Promise<CalendarState | null> {
    return (await this.#drawing.calendar?.state()) ?? null;
  }

  /** The time off kept changed: ends once the team's calendar shows it, or it is known why not. */
  async timeOffKept(): Promise<void> {
    await this.#drawing.calendar?.write(this.#last?.plan.people ?? []);
  }

  /** Another server told of a change, which may be a pull: the next read makes sure of the tasks. */
  doubt(): void {
    this.#src.tasks.doubt?.();
  }

  /** When the task source was last pulled. */
  pulledAt(): Promise<string> {
    return this.#src.tasks.pulledAt();
  }

  /** Why the last pull failed; null when it did not. */
  async #failure(): Promise<PullFailure | null> {
    return (await this.#src.tasks.pullState())?.failure ?? null;
  }

  /** The built plan saying how the pulls go and when the last was, where there is a task source to pull. */
  async #synced({ plan, notes, timezone }: Drawn): Promise<Built> {
    const state = await this.#src.tasks.pullState();
    if (state === null) return { plan, notes };
    const { failure, source } = state;
    const failed = failure === null ? {} : { failure, error: pullFailureWords(failure) };
    const asOf = filled(await this.#src.tasks.pulledAt()) ?? plan.asOf;
    return { plan: { ...plan, asOf, sync: { source, timezone, ...failed } }, notes };
  }

  /** The project of the last plan a record kept under this one is of now: itself, or the one that had its name. */
  projectNow(kept: string | null): string | null {
    return this.#drawing.projectNow(this.#last?.plan.projects ?? [], kept);
  }

  /** What the projects and the tasks of the last plan are called by now, asked for by what a record was kept under. */
  calledNow(): CalledNow {
    return { project: (kept) => this.projectNow(kept), key: keysNow(this.#last?.plan.items ?? []) };
  }
}
