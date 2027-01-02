// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What leaves in an exported file: the plan narrowed to the person exporting by the rules it is always narrowed by
 * (`seen.ts`), then to the one project asked for, each part named here.
 *
 * @remarks
 * The whole workspace is all this person sees of it. A project's file holds nothing of another: no procurement of no
 * project, no settings, and of the people only those its records name.
 *
 * @security one who exports - the file never holds more than the page shows them; a part of the plan leaves only once
 *   it is named here
 */
import {
  oneProject,
  taskPlacesOf,
  type ExportedMoney,
  type ExportedSettings,
  type GanttPerson,
  type GanttPlan,
  type TaskPlaces,
  type WorkspaceExport,
  type WorkspaceView,
} from '@vikha/domain';
import { RefusedError, without } from './recording.ts';
import { OWNERS_RIGHTS } from './rights.ts';
import { peopleReached, planSeen, type Viewer } from './seen.ts';
import { historyAmong } from './seenMoney.ts';
import { withAuthorsNamed } from './seenPeople.ts';
import { filled } from './values.ts';

/** What a file is written from: the plan as built, the settings as this person sees them, Vikha's version, the time. */
interface Exporting {
  readonly plan: GanttPlan;
  readonly view: WorkspaceView;
  readonly madeBy: string;
  readonly madeAt: string;
}

/** A project asked for that the person does not see, or that is not there: told the same way. */
export class UnknownProjectError extends RefusedError {
  /** The refusal of this project. */
  constructor(project: string) {
    super(`No project «${project}» among those that may be seen`);
  }
}

/** The plan without what was decided about its problems: a file does not hold it, so it names nobody for it. */
function withoutDecisions(plan: GanttPlan): GanttPlan {
  return without(plan, ['checks', 'dismissed']);
}

/** A plan a file is written from, and the people whose records it holds: the others are there by name alone. */
interface Held {
  readonly plan: GanttPlan;
  readonly reached: readonly GanttPerson[];
}

/**
 * The plan already seen by a person, with this project alone: the hours on its tasks they are not sent too.
 *
 * @throws UnknownProjectError when the project is not among those seen.
 */
function ofProject(seen: GanttPlan, project: string, places: TaskPlaces): Held {
  if (!seen.projects.some(({ id }) => id === project)) throw new UnknownProjectError(project);
  const { costs = [], unplaced = [] } = seen;
  const own = { ...seen, costs: costs.filter((cost) => cost.project === project) };
  const viewer = { rights: OWNERS_RIGHTS.within(project), team: new Set<string>(), places };
  const plan = {
    ...planSeen(own, viewer),
    unplaced: unplaced
      .filter((payment) => payment.project === project)
      .map((payment) => ({ ...payment, log: historyAmong({ ...payment, project }, [project]) })),
  };
  return { plan: withAuthorsNamed(plan, seen.people), reached: peopleReached(own, viewer) };
}

/** The plan's work as the file holds it, each person whose records it holds with their card, their weeks, countries and days of leave, and their email when the settings show it. */
function workOf({ plan, reached }: Held, team: WorkspaceView['team']): WorkspaceExport['plan'] {
  const { asOf, taskUrlBase, timeOff, items, links, worklogs, work } = plan;
  const whole = new Set(reached.map(({ id }) => id));
  const emails = new Map(team.filter(({ id }) => whole.has(id)).map(({ id, email }) => [id, email]));
  const people = plan.people.map((person) => ({
    ...{ id: person.id, name: person.name, short: person.short, norm: person.norm },
    ...(person.card === undefined ? {} : { card: person.card }),
    ...(person.weeks === undefined ? {} : { weeks: person.weeks }),
    ...(person.countries === undefined ? {} : { countries: person.countries }),
    ...(person.leave === undefined ? {} : { leave: person.leave }),
    email: filled(emails.get(person.id)),
  }));
  const projects = plan.projects.map((project) => ({
    ...project,
    code: project.code ?? null,
    formerNames: project.formerNames ?? [],
  }));
  return {
    asOf,
    taskUrlBase,
    people,
    timeOff,
    projects,
    items,
    links,
    worklogs,
    ...(work === undefined ? {} : { work }),
  };
}

/**
 * The planning rates as the file holds them, without whose they are and what is offered today; null while there is
 * nothing to count by them: no payment the reader is sent, and no rate beyond the dollar's own.
 */
function ratesOf({ finance, payments = [], unplaced = [], paymentsAsOf }: GanttPlan): ExportedMoney['finance'] {
  if (finance === undefined) return null;
  const { reporting, rates, paidShare } = finance;
  const hasPayments = paymentsAsOf !== undefined || payments.length + unplaced.length > 0;
  return hasPayments || Object.keys(rates).length > 1 ? { reporting, rates, paidShare } : null;
}

/** The plan's money as the file holds it. */
function moneyOf(plan: GanttPlan): ExportedMoney {
  const { payments = [], unplaced = [], costs = [] } = plan;
  return { finance: ratesOf(plan), payments, unplaced, costs };
}

/** The settings that carry over to another workspace: nothing it signs in with. */
function settingsOf({ tracker, ai, automations, holidays }: WorkspaceView): ExportedSettings {
  const { site, projects, prioritiesPage, fields, statuses } = tracker;
  const chosen = { projects, project: oneProject(projects) };
  return { tracker: { site, ...chosen, prioritiesPage, fields, statuses }, ai, automations, holidays };
}

/**
 * The file of the whole workspace (`project` null) or of one project, as this person may export it.
 *
 * @throws UnknownProjectError when the project is not among those the person sees.
 */
export function exported(from: Exporting, viewer: Viewer, project: string | null): WorkspaceExport {
  const { view, madeBy, madeAt } = from;
  const plan = withoutDecisions(from.plan);
  const { rights } = viewer;
  const seen = planSeen(plan, viewer);
  const held =
    project === null
      ? { plan: seen, reached: peopleReached(plan, viewer) }
      : ofProject(seen, project, taskPlacesOf(plan.items));
  const isWhole = project === null && rights.sees(null);
  const isMoneySeen = rights.may('payments', 'see') || rights.may('costs', 'see');
  return {
    format: 'vikha-export',
    version: 1,
    madeBy,
    madeAt,
    project,
    workspace: { name: view.name, timezone: view.timezone },
    plan: workOf(held, view.team),
    money: isMoneySeen ? moneyOf(held.plan) : null,
    settings: isWhole && rights.may('settings', 'see') ? settingsOf(view) : null,
  };
}
