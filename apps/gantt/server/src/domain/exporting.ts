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
  ROLE_TEMPLATES,
  type ExportedMoney,
  type ExportedSettings,
  type GanttPlan,
  type WorkspaceExport,
  type WorkspaceView,
} from '@vikha/domain';
import { withoutPicture } from './profile.ts';
import { RefusedError } from './recording.ts';
import { historyAmong, planSeen, type Viewer } from './seen.ts';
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

/**
 * The plan already seen by a person, with this project alone.
 *
 * @throws UnknownProjectError when the project is not among those seen.
 */
function ofProject(seen: GanttPlan, project: string): GanttPlan {
  if (!seen.projects.some(({ id }) => id === project)) throw new UnknownProjectError(project);
  const { costs = [], unplaced = [] } = seen;
  const access = { ...ROLE_TEMPLATES.owner, projects: [project] };
  const own = { ...seen, costs: costs.filter((cost) => cost.project === project) };
  return {
    ...planSeen(own, { access, person: null, team: new Set() }),
    unplaced: unplaced
      .filter((payment) => payment.project === project)
      .map((payment) => ({ ...payment, log: historyAmong({ ...payment, project }, access.projects) })),
  };
}

/** The plan's work as the file holds it, each person with their card, their weeks, countries and days of leave, and their email when the settings show it. */
function workOf(plan: GanttPlan, team: WorkspaceView['team']): WorkspaceExport['plan'] {
  const { asOf, taskUrlBase, timeOff, items, worklogs } = plan;
  const emails = new Map(team.map(({ id, email }) => [id, email]));
  const people = plan.people.map((person) => ({
    ...withoutPicture(person),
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
  return { asOf, taskUrlBase, people, timeOff, projects, items, worklogs };
}

/** The plan's money as the file holds it. */
function moneyOf({ finance, payments = [], unplaced = [], costs = [] }: GanttPlan): ExportedMoney {
  return { finance: finance ?? null, payments, unplaced, costs };
}

/** The settings that carry over to another workspace: nothing it signs in with. */
function settingsOf({ tracker, ai, automations, holidays }: WorkspaceView): ExportedSettings {
  const { site, project, prioritiesPage, fields, statuses } = tracker;
  return { tracker: { site, project, prioritiesPage, fields, statuses }, ai, automations, holidays };
}

/**
 * The file of the whole workspace (`project` null) or of one project, as this person may export it.
 *
 * @throws UnknownProjectError when the project is not among those the person sees.
 */
export function exported(from: Exporting, viewer: Viewer, project: string | null): WorkspaceExport {
  const { plan, view, madeBy, madeAt } = from;
  const { areas, projects } = viewer.access;
  const seen = planSeen(plan, viewer);
  const held = project === null ? seen : ofProject(seen, project);
  const isWhole = project === null && projects === 'all';
  return {
    format: 'vikha-export',
    version: 1,
    madeBy,
    madeAt,
    project,
    workspace: { name: view.name, timezone: view.timezone },
    plan: workOf(held, view.team),
    money: areas.money === 'none' ? null : moneyOf(held),
    settings: isWhole && areas.settings !== 'none' ? settingsOf(view) : null,
  };
}
