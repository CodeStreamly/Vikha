// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A Jira item as a task in Vikha's words: the item the chart draws, its project, the people and the time it names, and
 * how its work began.
 *
 * @remarks
 * Only people: an app account («Automation for Jira», accountType «app») or a service-desk customer is no one who can
 * take work, so it is left out. A person Jira sends without a name is named by their account id.
 */
import { day } from '../../domain/days.ts';
import { prefixOf } from '../../domain/taskPrefix.ts';
import type { LoggedTime, SourcedTask, TaskPerson } from '../../domain/tasks.ts';
import { filled } from '../../domain/values.ts';
import type { ProjectWay } from '../../domain/workspace.ts';
import { beginningOf, itemOf } from './issues.ts';
import { choiceIn, optionIn, ownProjectIn, type RawItem, type RawUser } from './raw.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';

/** Jira's accountType of a person; «app» is a bot, «customer» a service-desk customer. */
const HUMAN = 'atlassian';

/** The person a Jira user is, or null for an app account or a user without an id. */
function personOf(user: RawUser): TaskPerson | null {
  const id = user.accountId;
  if (id === undefined || (user.accountType ?? HUMAN) !== HUMAN) return null;
  return { id, name: filled(user.displayName) ?? id };
}

/** The people an item names: the authors of its changes, then its assignee. */
function peopleOf(raw: RawItem): TaskPerson[] {
  const authors = (raw.changelog?.histories ?? []).map((entry) => entry.author ?? {});
  return [...authors, raw.fields?.assignee ?? {}].flatMap((user) => personOf(user) ?? []);
}

/** Every worklog of an item: by whom, on the day it started, how long. */
function loggedOf(raw: RawItem): LoggedTime[] {
  return (raw.worklogs ?? []).map((log) => ({
    person: filled(log.author?.accountId),
    date: filled(day(log.started)),
    seconds: log.timeSpentSeconds ?? 0,
  }));
}

/** The site the items were pulled from, what tells their projects, and the projects' names when last read. */
export interface SiteProjects {
  readonly site: string;
  /** The names of the options that name projects, by the options' ids. */
  readonly names: Readonly<Record<string, string>>;
  /** The names of Jira's own projects, by their ids: apart, since an option may have the id of a project. */
  readonly own?: Readonly<Record<string, string>> | undefined;
  /** What told every project at the last pull, as a person said it; absent where nobody did. */
  readonly way?: ProjectWay | undefined;
  /**
   * What tells each Jira project, by its id, as decided when its first tasks were read; absent in what a release before
   * several projects left, where the shape's field told them all.
   */
  readonly ways?: Readonly<Record<string, ProjectWay>> | undefined;
}

/** The value kept under this id. */
function under<Value>(kept: Readonly<Record<string, Value>> | undefined, id: string): Value | undefined {
  return new Map(Object.entries(kept ?? {})).get(id);
}

/** What tells an item's project: the field the shape names where nothing decided it. */
function wayOf({ fields }: RawItem, shape: TrackerShape, projects: SiteProjects | null): ProjectWay {
  const own = ownProjectIn(fields?.['project']);
  const decided = own === null ? undefined : under(projects?.ways, own.id);
  return projects?.way ?? decided ?? { by: 'field', field: shape.fields.project };
}

/** What a task says of its project. */
type Placed = Pick<SourcedTask, 'project' | 'origin'>;

/** The id Vikha keeps for a project of Jira itself, by its id there: of this site only, and unlike any option's. */
export function ownProjectId(site: string, id: string): string {
  return `${site} project ${id}`;
}

/**
 * The project an item is of in Jira itself, by its id there, its name at the last pull and its key; none for one read
 * without it.
 */
function ownProject({ key, fields }: RawItem, { site, own: names }: SiteProjects): Placed {
  const own = ownProjectIn(fields?.['project']);
  if (own === null) return { project: null };
  const origin = { id: ownProjectId(site, own.id), readAs: own.name, key: prefixOf(key) };
  return { project: under(names, own.id) ?? own.name, origin };
}

/**
 * The project an item names: by its name at the last pull when that is known, since renaming one leaves the items of it
 * as they were.
 */
function projectIn(raw: RawItem, shape: TrackerShape, projects: SiteProjects | null): Placed {
  const way = wayOf(raw, shape, projects);
  if (projects !== null && way.by === 'own') return ownProject(raw, projects);
  const value = way.by === 'own' ? null : raw.fields?.[way.field];
  const choice = choiceIn(value);
  if (projects === null || choice === null) return { project: optionIn(value) };
  const origin = { id: `${projects.site} ${choice.id}`, readAs: choice.name };
  return { project: under(projects.names, choice.id) ?? choice.name, origin };
}

/** The task a Jira item is, on a site of this shape; its project by its name alone before a pull told the names. */
export function taskOf(
  raw: RawItem,
  shape: TrackerShape = USUAL_SHAPE,
  projects: SiteProjects | null = null,
): SourcedTask {
  return {
    item: itemOf(raw, shape),
    ...projectIn(raw, shape, projects),
    people: peopleOf(raw),
    logged: loggedOf(raw),
    beginning: beginningOf(raw, shape),
  };
}
