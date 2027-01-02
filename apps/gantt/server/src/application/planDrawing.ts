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
import { listsOf, USUAL_KEPT } from '../domain/keptWork.ts';
import type { OwnTasks } from '../domain/ownTasks.ts';
import { PAYMENTS_NOTE } from '../domain/placing.ts';
import { buildPlan } from '../domain/plan.ts';
import { knownWith, projectNow, type KnownProject } from '../domain/projects.ts';
import type { Built } from '../domain/seen.ts';
import type { DayRates } from '../domain/planningRates.ts';
import { lastChanged, sourcedOwn } from '../domain/sourcedOwn.ts';
import { besideOwn } from '../domain/taskPrefix.ts';
import { filled } from '../domain/values.ts';
import { withRecords, type Recorded } from './planRecords.ts';
import type { PlanSources } from './planSources.ts';
import { rankingKept, pullRanking } from './projectRanking.ts';
import { projectsLearned } from './projects.ts';

/** No task kept in Vikha. */
const NONE_OWN: OwnTasks = { tasks: [], links: [], work: listsOf(USUAL_KEPT) };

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
 * A plan as built, with what it takes to draw it again without reading its sources: what could not be read beside the
 * tasks then, the people as the tracker and the team name them, the pull and the change it is of, and the zone.
 */
export interface Drawn extends Built {
  /** What could not be read beside the tasks when they were pulled, as the notes say it. */
  readonly unread: readonly string[];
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
  #known: readonly KnownProject[] = [];

  /** Over these sources; nothing is read yet. */
  constructor(sources: PlanSources) {
    this.#src = sources;
  }

  /** The project a record kept under this one is of now: one of these, or the one that had its name. */
  projectNow(projects: GanttPlan['projects'], kept: string | null): string | null {
    return projectNow(knownWith(this.#known, projects), kept);
  }

  /** The plan from every source, pulling the tasks first when asked. */
  async build(pull: boolean): Promise<Drawn> {
    const unread: string[] = [];
    if (pull) {
      await this.#src.tasks.pull();
      await pullRanking(this.#src.priorities, unread);
    }
    return this.anew(unread);
  }

  /**
   * The plan with what any server pulled and saved last, on today's day: as drawn when nothing was since, else drawn
   * anew.
   */
  async standing(drawn: Drawn): Promise<Drawn> {
    const [was, now] = [drawn.standing, await this.#standing()];
    const isSame = now.pull === was.pull && now.change === was.change && now.day === was.day;
    return isSame ? drawn : this.anew(drawn.unread);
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
   * The plan from the tasks as last pulled, those kept in Vikha and the projects as known now, with this that could not be
   * read beside them.
   *
   * @remarks
   * Which pull and which change they are of is asked before they are read: one kept between the two is drawn at the next
   * read.
   */
  async anew(unread: readonly string[]): Promise<Drawn> {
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
      links: own.links,
      known: this.#known,
      team,
      priorities: await rankingKept(this.#src.priorities),
      today: clock.today(),
      asOf: filled(await source.pulledAt()) ?? lastChanged(own),
      taskUrlBase: this.#src.taskUrlBase ?? '',
    });
    const attached = await this.#attach(plan);
    const notes = [...unread, ...beside.notes, ...attached.notes];
    const upTo = drawnUpTo(standing, attached);
    return { plan: attached.plan, notes, unread, standing: upTo, named: plan.people, timezone: team.timezone };
  }

  /** The built plan with the database's records read again, these rates offered. */
  async #repaid(built: Drawn, rates: DayRates | null): Promise<Drawn> {
    const notes = built.notes.filter((note) => !note.startsWith(PAYMENTS_NOTE));
    const attached = await this.#attach({ ...built.plan, people: built.named });
    const standing = drawnUpTo({ ...built.standing, rates }, attached);
    return { ...built, standing, plan: attached.plan, notes: [...notes, ...attached.notes] };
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
