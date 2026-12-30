// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Building the plan: pull the task source if asked, read every other source, join them; one build at a time.
 *
 * @remarks
 * Payments, procurements, fees, what was decided about the problems and what people chose to be known by come from our
 * database; one saved puts them into the last plan again without pulling the tasks. A source other than the task source that cannot be read does not cost the
 * plan: the plan is built without it and the reason is listed in `notes`. The task source failing on a pull is an error: the caller keeps the last
 * plan and the page says the refresh failed; why it failed is on the plan (`sync`) until a pull works again.
 */
import type { GanttPlan, PullFailure } from '@vikha/domain';
import { PAYMENTS_NOTE } from '../domain/placing.ts';
import { buildPlan } from '../domain/plan.ts';
import { knownWith, projectNow, type KnownProject } from '../domain/projects.ts';
import type { PlanGround } from '../domain/rights.ts';
import type { Built } from '../domain/seen.ts';
import type { OwnTasks } from '../domain/ownTasks.ts';
import { prioritiesNote, pullFailureWords } from '../domain/pullFailure.ts';
import { lastChanged, sourcedOwn } from '../domain/sourcedOwn.ts';
import { besideOwn } from '../domain/taskPrefix.ts';
import { filled } from '../domain/values.ts';
import { CalendarExchange, type CalendarState } from './calendarExchange.ts';
import { NOT_READ, takeIn, type CalendarRead } from './calendarReading.ts';
import { withRecords } from './planRecords.ts';
import { projectsLearned } from './projects.ts';
import { Serial, SharedStep } from '@vikha/domain';
import { keysNow } from '../domain/keysNow.ts';
import { idsKeptUnder, type CalledNow } from '../domain/stored.ts';
import type { PlanSources } from './planSources.ts';
/** No task kept in Vikha. */
const NONE_OWN: OwnTasks = { tasks: [], work: { statuses: [], types: [] } };

/** The message of anything thrown, as Python's `str(exc)` gives it. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A plan as built, with what it takes to draw it again without reading its sources: the calendar as last read, with
 * what could not be read beside the tasks then, the people as the tracker and the team name them, and the zone.
 */
interface Drawn extends Built {
  readonly away: CalendarRead;
  readonly named: GanttPlan['people'];
  /** The time zone the plan's times are in. */
  readonly timezone: string;
}

/** The plan as last built and the way to build it again. */
export class PlanService {
  readonly #src: PlanSources;
  #priorities: Record<string, number> = {};
  #known: readonly KnownProject[] = [];
  readonly #calendar: CalendarExchange | null;
  #last: Drawn | null = null;
  readonly #line = new Serial();
  readonly #pull = new SharedStep(this.#line, () => this.#pulled());
  #opening: () => Promise<void> = () => Promise.resolve();

  /** A service over these sources; nothing is read yet. */
  constructor(sources: PlanSources) {
    this.#src = sources;
    this.#calendar = sources.calendar ? new CalendarExchange(sources.calendar, sources.clock) : null;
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

  /** The projects, people and tasks of the plan as last built, whatever its payments are by now; built the first time. */
  async ground(): Promise<PlanGround> {
    await this.#opening();
    return this.#line.run(async () => {
      this.#last ??= await this.#build(false);
      return this.#last.plan;
    });
  }

  /**
   * Pull the task source and build again, once for all who ask before the pull begins, then tell whoever follows the
   * workspace; a pull that fails for another reason than the one before tells them too.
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
      this.#last = await this.#build(true);
    } catch (error) {
      const failure = await this.#failure();
      if (failure !== before) await this.#src.tell?.();
      throw failure === null ? error : new Error(pullFailureWords(failure), { cause: error });
    }
    await this.#src.tell?.();
    return this.#synced(this.#last);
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
   * The save is handed the project ids payments and procurements, deleted ones included, are kept under, as they are
   * kept, read right before it.
   *
   * Whoever reads the plan meanwhile waits for it, so nobody told of the change is given the plan from before it.
   */
  rebuiltAfter<T>(save: (keptUnder: ReadonlySet<string>) => Promise<T>): Promise<T> {
    return this.#line.run(async () => {
      const { payments, costs } = this.#src;
      const saved = await save(idsKeptUnder(await payments.all(), (await costs?.projectIds()) ?? []));
      if (this.#last !== null) this.#last = await this.#drawn(this.#last.away);
      return saved;
    });
  }

  /** The people of the plan as the tracker and the team name them, whatever they chose to be known by. */
  async namedPeople(): Promise<GanttPlan['people']> {
    await this.last();
    return this.#last?.named ?? [];
  }

  /** How the exchange with the team's calendar stands; null without one. */
  async calendarState(): Promise<CalendarState | null> {
    return (await this.#calendar?.state()) ?? null;
  }

  /** The time off kept changed: ends once the team's calendar shows it, or it is known why not. */
  async timeOffKept(): Promise<void> {
    await this.#calendar?.write(this.#last?.plan.people ?? []);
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
    const { failure, source } = state;
    const failed = failure === null ? {} : { failure, error: pullFailureWords(failure) };
    return { plan: { ...plan, sync: { source, timezone, ...failed } }, notes };
  }

  /** The project of the last plan a record kept under this one is of now: itself, or the one that had its name. */
  projectNow(kept: string | null): string | null {
    return projectNow(knownWith(this.#known, this.#last?.plan.projects ?? []), kept);
  }

  /** What the projects and the tasks of the last plan are called by now, asked for by what a record was kept under. */
  calledNow(): CalledNow {
    return { project: (kept) => this.projectNow(kept), key: keysNow(this.#last?.plan.items ?? []) };
  }

  /** The built plan with the payments read again. */
  async #repaid(built: Drawn): Promise<Drawn> {
    const notes = built.notes.filter((note) => !note.startsWith(PAYMENTS_NOTE));
    const attached = await this.#attach({ ...built.plan, people: built.named });
    return { ...built, plan: attached.plan, notes: [...notes, ...attached.notes] };
  }

  /** The priorities read again, or a note why not; what their page answered goes to the error report alone. */
  async #readPriorities(notes: string[]): Promise<void> {
    const { priorities } = this.#src;
    if (priorities === null || priorities === undefined) return;
    try {
      this.#priorities = await priorities.page.read();
    } catch (error) {
      priorities.reporter.report(error, { action: 'read the priorities' });
      notes.push(prioritiesNote(error));
    }
  }

  /** The plan from every source, pulling the tasks first when asked; the team's calendar is written after it. */
  async #build(pull: boolean): Promise<Drawn> {
    const notes: string[] = [];
    if (pull) {
      await this.#src.tasks.pull();
      await this.#readPriorities(notes);
    }
    const away = (await this.#calendar?.read()) ?? NOT_READ;
    const drawn = await this.#drawn({ ...away, notes: [...notes, ...away.notes] });
    void this.#calendar?.write(drawn.plan.people);
    return drawn;
  }

  /** The plan from the tasks as last pulled, those kept in Vikha and the projects as known now, once what the calendar holds is taken in. */
  async #drawn(away: CalendarRead): Promise<Drawn> {
    const { tasks: source, team: people, clock, projects, calendar } = this.#src;
    const own = (await this.#src.ownTasks?.all()) ?? NONE_OWN;
    const ours = sourcedOwn(own);
    const beside = besideOwn(await source.tasks(), ours);
    const tasks = [...beside.tasks, ...ours];
    this.#known = projects ? await projectsLearned(projects, tasks, clock.today()) : [];
    const team = await people.read();
    const plan = buildPlan({
      tasks,
      known: this.#known,
      team,
      priorities: this.#priorities,
      today: clock.today(),
      asOf: filled(await source.pulledAt()) ?? lastChanged(own),
      taskUrlBase: this.#src.taskUrlBase ?? '',
    });
    if (calendar) await takeIn(calendar, away, { team, people: plan.people, tasks: source });
    const attached = await this.#attach(plan);
    const notes = [...away.notes, ...beside.notes, ...attached.notes];
    return { plan: attached.plan, notes, away, named: plan.people, timezone: team.timezone };
  }

  /** The plan with the database's records as they are now, and the notes about them. */
  #attach(built: GanttPlan): Promise<Built> {
    const known = knownWith(this.#known, built.projects);
    return withRecords(built, this.#src, (kept) => projectNow(known, kept));
  }
}
