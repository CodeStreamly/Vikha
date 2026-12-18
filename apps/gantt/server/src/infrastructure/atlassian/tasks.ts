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
import { optionIn, type RawItem, type RawUser } from './raw.ts';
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

/** The task a Jira item is, on a site of this shape. */
export function taskOf(raw: RawItem, shape: TrackerShape = USUAL_SHAPE): SourcedTask {
  return {
    item: itemOf(raw, shape),
    project: optionIn(raw.fields?.[shape.fields.project]),
    people: peopleOf(raw),
    logged: loggedOf(raw),
  };
}
