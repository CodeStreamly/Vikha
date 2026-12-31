// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan drawn from its sources, all of it or what changed since it was drawn.
 *
 * @remarks
 * A source other than the task source that cannot be read does not cost the plan: it is drawn without it and the reason
 * is listed in `notes`.
 */
import type { GanttPlan } from '@vikha/domain';
import type { OwnTasks } from '../domain/ownTasks.ts';
import { PAYMENTS_NOTE } from '../domain/placing.ts';
import { buildPlan } from '../domain/plan.ts';
import { knownWith, projectNow, type KnownProject } from '../domain/projects.ts';
import { prioritiesNote } from '../domain/pullFailure.ts';
import type { Built } from '../domain/seen.ts';
import type { DayRates } from '../domain/planningRates.ts';
import { lastChanged, sourcedOwn } from '../domain/sourcedOwn.ts';
import { besideOwn } from '../domain/taskPrefix.ts';
import { filled } from '../domain/values.ts';
import { CalendarExchange } from './calendarExchange.ts';
import { NOT_READ, takeIn, type CalendarRead, type PlanRead } from './calendarReading.ts';
import { withRecords, type Recorded } from './planRecords.ts';
import type { PlanSources } from './planSources.ts';
import { projectsLearned } from './projects.ts';

/** No task kept in Vikha. */
const NONE_OWN: OwnTasks = { tasks: [], work: { statuses: [], types: [] } };

/**
 * Up to where a plan was drawn: by numbers any server moves, of the last pull and the last change (null where none
 * does), the day it is of, and the rates of the day offered then.
 */
interface Standing {
  readonly pull: number | null;
  readonly change: number | null;
  readonly day: string;
  readonly rates: DayRates | null;
}

/**
 * A plan as built, with what it takes to draw it again without reading its sources: the calendar as last read, with
 * what could not be read beside the tasks then, the people as the tracker and the team name them, the pull and the
 * change it is of, and the zone.
 */
export interface Drawn extends Built {
  readonly away: CalendarRead;
  readonly standing: Standing;
  readonly named: GanttPlan['people'];
  /** The time zone the plan's times are in. */
  readonly timezone: string;
}

/** Up to where this plan was drawn: of no change while a rate it counts by could not be kept, so the next reading keeps it. */
function drawnUpTo(standing: Standing, { hasKeptRates }: Recorded): Standing {
  return hasKeptRates ? standing : { ...standing, change: null };
}

/** The plan drawn over these sources, one drawing at a time. */
export class PlanDrawing {
  readonly #src: PlanSources;
  #priorities: Record<string, number> = {};
  #known: readonly KnownProject[] = [];
  /** The exchange with the team's calendar; null without one. */
  readonly calendar: CalendarExchange | null;

  /** Over these sources; nothing is read yet. */
  constructor(sources: PlanSources) {
    this.#src = sources;
    this.calendar = sources.calendar ? new CalendarExchange(sources.calendar, sources.clock) : null;
  }

  /** The project a record kept under this one is of now: one of these, or the one that had its name. */
  projectNow(projects: GanttPlan['projects'], kept: string | null): string | null {
    return projectNow(knownWith(this.#known, projects), kept);
  }

  /** The plan from every source, pulling the tasks first when asked; the team's calendar is written after it. */
  async build(pull: boolean): Promise<Drawn> {
    const notes: string[] = [];
    if (pull) {
      await this.#src.tasks.pull();
      await this.#readPriorities(notes);
    }
    const away = (await this.calendar?.read()) ?? NOT_READ;
    const drawn = await this.anew({ ...away, notes: [...notes, ...away.notes] });
    void this.calendar?.write(drawn.plan.people);
    return drawn;
  }

  /**
   * The plan with what any server pulled and saved last, on today's day: as drawn when nothing was since, else drawn
   * anew.
   *
   * @remarks
   * Only a pull, which may name people nobody knew, has the calendar's events taken in again. For a change they are not:
   * of two servers that read the calendar before and after an event moved, each would move its request back, and tell
   * the other to draw again, without end.
   */
  async standing(drawn: Drawn): Promise<Drawn> {
    const [was, now] = [drawn.standing, await this.#standing()];
    if (now.pull !== was.pull) return this.anew(drawn.away);
    return now.change === was.change && now.day === was.day ? drawn : this.anew(drawn.away, true);
  }

  /**
   * The same plan, with the database's records as they are now: nothing is read again while the last change saved is the
   * one it was drawn of, since every save of a record moves its number.
   */
  async current(drawn: Drawn): Promise<Drawn> {
    const plan = await this.standing(drawn);
    if (plan !== drawn) return plan;
    const { change, rates } = drawn.standing;
    const offered = await this.#offered();
    return change !== null && offered === rates ? drawn : this.#repaid(drawn, offered);
  }

  /**
   * The plan from the tasks as last pulled, those kept in Vikha and the projects as known now, once what the calendar holds is
   * taken in, unless it was already.
   *
   * @remarks
   * Which pull and which change they are of is asked before they are read: one kept between the two is drawn at the next
   * read.
   */
  async anew(away: CalendarRead, isTakenIn = false): Promise<Drawn> {
    const { tasks: source, team: people, clock, projects } = this.#src;
    const standing = await this.#standing();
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
    if (!isTakenIn) await this.#takeIn(away, { team, people: plan.people, tasks: source });
    const attached = await this.#attach(plan);
    const notes = [...away.notes, ...beside.notes, ...attached.notes];
    const upTo = drawnUpTo(standing, attached);
    return { plan: attached.plan, notes, away, standing: upTo, named: plan.people, timezone: team.timezone };
  }

  /** The built plan with the database's records read again, these rates offered. */
  async #repaid(built: Drawn, rates: DayRates | null): Promise<Drawn> {
    const notes = built.notes.filter((note) => !note.startsWith(PAYMENTS_NOTE));
    const attached = await this.#attach({ ...built.plan, people: built.named });
    const standing = drawnUpTo({ ...built.standing, rates }, attached);
    return { ...built, standing, plan: attached.plan, notes: [...notes, ...attached.notes] };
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

  /** Take in what the calendar held when it was read, for these people of the plan; nothing without a calendar. */
  async #takeIn(away: CalendarRead, read: PlanRead): Promise<void> {
    const { calendar } = this.#src;
    if (calendar) await takeIn(calendar, away, read);
  }

  /** The last pull and the last change by now, the day, and the rates offered on it. */
  async #standing(): Promise<Standing> {
    const { tasks, lastChange, clock } = this.#src;
    const [pull = null, change = null] = await Promise.all([tasks.standing?.(), lastChange?.()]);
    return { pull, change, day: clock.today(), rates: await this.#offered() };
  }

  /** The rates of the day offered by now; null when there are none. */
  async #offered(): Promise<DayRates | null> {
    return (await this.#src.rates?.offered()) ?? null;
  }

  /** The plan with the database's records as they are now, and the notes about them. */
  #attach(built: GanttPlan): Promise<Recorded> {
    const known = knownWith(this.#known, built.projects);
    return withRecords(built, this.#src, (kept) => projectNow(known, kept));
  }
}
