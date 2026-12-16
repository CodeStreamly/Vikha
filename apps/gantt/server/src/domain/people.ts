// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The people on the chart and their time off: the team of config.toml, plus anyone else Jira names.
 *
 * @remarks
 * Only people: an app account («Automation for Jira», accountType «app») is no one who can record money or take work.
 * A calendar event belongs to the people its title names; one naming nobody on the chart belongs to whoever created
 * it (their config.toml `email`). An event inside one day keeps its hours, at most the person's working day (a fifth
 * of their week).
 */
import { roundHalfEven, type GanttPerson, type TimeOffEntry } from '@vikha/domain';
import { byKeys, byText } from './days.ts';
import type { RawItem, RawUser } from './raw.ts';
import { byId, DEFAULT_WEEK_HOURS, namesOf, type Team } from './team.ts';
import { isFor, type TimeOff } from './timeOff.ts';
import { filled } from './values.ts';

/** Jira's accountType of a person; «app» is a bot, «customer» a service-desk customer. */
const HUMAN = 'atlassian';

/** Working days in a week: a day's hours are a fifth of the week's. */
const WORKING_DAYS = 5;

/** A person's initials: the first letters of their first two words, upper case. */
function short(name: string): string {
  const words = name
    .replaceAll('.', ' ')
    .split(/\s+/u)
    .filter((word) => word !== '');
  const initials = words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('');
  return filled(initials.toUpperCase()) ?? '?';
}

/** A member's full name from Jira, unless Jira holds only a login («a.novak»): then config.toml's. */
function displayName(jiraName: string | undefined, configName: string): string {
  return jiraName?.trim().includes(' ') ? jiraName : configName;
}

/** The users an item names: the authors of its changes, then its assignee. */
function usersOf(raw: RawItem): RawUser[] {
  const authors = (raw.changelog?.histories ?? []).map((entry) => entry.author ?? {});
  return [...authors, raw.fields?.assignee ?? {}];
}

/** Every person Jira names on these items (assignees and authors of changes), id to name. */
function jiraNames(raws: readonly RawItem[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const user of raws.flatMap(usersOf)) {
    const id = user.accountId;
    if (id !== undefined && (user.accountType ?? HUMAN) === HUMAN) names.set(id, filled(user.displayName) ?? id);
  }
  return names;
}

/** The team of config.toml, then everyone else Jira names, by name; the others with the default norm. */
export function people(team: Team, raws: readonly RawItem[]): GanttPerson[] {
  const names = jiraNames(raws);
  const out = team.members.map((member): GanttPerson => {
    const name = displayName(names.get(member.id), member.name);
    return { id: member.id, name, short: short(name), norm: member.weekHours };
  });
  const known = byId(team);
  const others = [...names].filter(([id]) => !known.has(id)).sort((a, b) => byText(a[1], b[1]));
  return [...out, ...others.map(([id, name]) => ({ id, name, short: short(name), norm: DEFAULT_WEEK_HOURS }))];
}

/** Who an event belongs to: the people its title names, else whoever created it. */
function owners(
  event: TimeOff,
  names: ReadonlyMap<string, readonly string[]>,
  creators: ReadonlyMap<string, string>,
): string[] {
  const named = [...names].filter(([, all]) => isFor(event, all)).map(([id]) => id);
  const creator = creators.get(event.creator.toLowerCase());
  return named.length === 0 && creator !== undefined ? [creator] : named;
}

/** The calendar's events as time off, each for the people it belongs to. */
function calendarTimeOff(team: Team, everyone: readonly GanttPerson[], events: readonly TimeOff[]): TimeOffEntry[] {
  const members = byId(team);
  const names = new Map(
    everyone.map((p) => {
      const member = members.get(p.id);
      return [p.id, member ? namesOf(member) : [p.name]];
    }),
  );
  const norms = new Map(everyone.map((p) => [p.id, p.norm]));
  const creators = new Map(team.members.filter((m) => m.email !== '' && norms.has(m.id)).map((m) => [m.email, m.id]));
  return events.flatMap((event) =>
    owners(event, names, creators).map((person) => ({
      person,
      from: event.first,
      to: event.last,
      note: event.summary.trim(),
      hours:
        event.hours === null ? null : roundHalfEven(Math.min(event.hours, (norms.get(person) ?? 0) / WORKING_DAYS), 2),
    })),
  );
}

/** Every day off: the calendar's events, and the days config.toml marks away, by first day and person. */
export function timeOff(team: Team, everyone: readonly GanttPerson[], events: readonly TimeOff[]): TimeOffEntry[] {
  const members = byId(team);
  const away = everyone.flatMap((p) =>
    (members.get(p.id)?.away ?? []).map(([from, to]) => ({ person: p.id, from, to, note: 'Day off', hours: null })),
  );
  return [...calendarTimeOff(team, everyone, events), ...away].sort(byKeys((t) => [t.from, t.person]));
}
