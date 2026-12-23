// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A Jira item as a task in Vikha's words: the item the chart draws, its own «Project», the people and the time it names.
 *
 * @remarks
 * Only people: an app account («Automation for Jira», accountType «app») or a service-desk customer is no one who can
 * take work, so it is left out. A person Jira sends without a name is named by their account id.
 */
import { day } from '../../domain/days.ts';
import type { LoggedTime, SourcedTask, TaskPerson } from '../../domain/tasks.ts';
import { filled } from '../../domain/values.ts';
import { itemOf } from './issues.ts';
import { choiceIn, optionIn, type RawItem, type RawUser } from './raw.ts';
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

/** The site the items were pulled from, and its projects' names at the last pull by their options' ids. */
export interface SiteProjects {
  readonly site: string;
  readonly names: Readonly<Record<string, string>>;
}

/**
 * The project an item names: by its name at the last pull when that is known, since renaming an option leaves the items
 * that carry it as they were.
 */
function projectIn(
  raw: RawItem,
  field: string,
  projects: SiteProjects | null,
): Pick<SourcedTask, 'project' | 'origin'> {
  const value = raw.fields?.[field];
  const choice = choiceIn(value);
  if (projects === null || choice === null) return { project: optionIn(value) };
  const origin = { id: `${projects.site} ${choice.id}`, readAs: choice.name };
  return { project: new Map(Object.entries(projects.names)).get(choice.id) ?? choice.name, origin };
}

/** The task a Jira item is, on a site of this shape; its project by its name alone before a pull told the names. */
export function taskOf(
  raw: RawItem,
  shape: TrackerShape = USUAL_SHAPE,
  projects: SiteProjects | null = null,
): SourcedTask {
  return {
    item: itemOf(raw, shape),
    ...projectIn(raw, shape.fields.project, projects),
    people: peopleOf(raw),
    logged: loggedOf(raw),
  };
}
