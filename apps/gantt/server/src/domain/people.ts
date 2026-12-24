// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The people on the chart and their time off: the team of config.toml, plus anyone else the tasks name.
 *
 * @remarks
 * The task source names only people, never an app account. A calendar event belongs to the people its title names; one naming nobody on the chart belongs to whoever created
 * it (their config.toml `email`). An event inside one day keeps its hours, at most the person's working day (a fifth
 * of their week).
 */
import { roundHalfEven, type GanttPerson, type TimeOffEntry } from '@vikha/domain';
import { byKeys, byText } from './days.ts';
import type { SourcedTask } from './tasks.ts';
import { byId, DEFAULT_WEEK_HOURS, namesOf, type Team } from './team.ts';
import { isFor, type TimeOff } from './timeOff.ts';
import { filled } from './values.ts';

/** Working days in a week: a day's hours are a fifth of the week's. */
const WORKING_DAYS = 5;

/** A person's initials: the first letters of their first two words, upper case. */
export function initialsOf(name: string): string {
  const words = name
    .replaceAll('.', ' ')
    .split(/\s+/u)
    .filter((word) => word !== '');
  const initials = words
    .slice(0, 2)
    .flatMap((word) => Array.from(word).slice(0, 1))
    .join('');
  return filled(initials.toUpperCase()) ?? '?';
}

/** A member's full name from the task source, unless it holds only a login («a.novak»): then config.toml's. */
function displayName(sourceName: string | undefined, configName: string): string {
  return sourceName?.trim().includes(' ') ? sourceName : configName;
}

/** Every person the tasks name (assignees and authors of changes), id to name; a later mention wins. */
function namesOn(tasks: readonly SourcedTask[]): Map<string, string> {
  return new Map(tasks.flatMap((task) => task.people.map((person) => [person.id, person.name] as const)));
}

/** The team of config.toml, then everyone else the tasks name, by name; the others with the default norm. */
export function people(team: Team, tasks: readonly SourcedTask[]): GanttPerson[] {
  const names = namesOn(tasks);
  const out = team.members.map((member): GanttPerson => {
    const name = displayName(names.get(member.id), member.name);
    return { id: member.id, name, short: initialsOf(name), norm: member.weekHours };
  });
  const known = byId(team);
  const others = [...names].filter(([id]) => !known.has(id)).sort((a, b) => byText(a[1], b[1]));
  return [...out, ...others.map(([id, name]) => ({ id, name, short: initialsOf(name), norm: DEFAULT_WEEK_HOURS }))];
}

/** Who an event belongs to: the people its title names, else whoever created it. */
function owners(
  event: TimeOff,
  names: ReadonlyMap<string, readonly [GanttPerson, readonly string[]]>,
  creators: ReadonlyMap<string, GanttPerson>,
): GanttPerson[] {
  const named = [...names.values()].filter(([, all]) => isFor(event, all)).map(([person]) => person);
  const creator = creators.get(event.creator.toLowerCase());
  return named.length === 0 && creator !== undefined ? [creator] : named;
}

/** The calendar's events as time off, each for the people it belongs to. */
function calendarTimeOff(team: Team, everyone: readonly GanttPerson[], events: readonly TimeOff[]): TimeOffEntry[] {
  const members = byId(team);
  const names = new Map(
    everyone.map((p) => {
      const member = members.get(p.id);
      return [p.id, [p, member ? namesOf(member) : [p.name]] as const];
    }),
  );
  const shown = new Map(everyone.map((p) => [p.id, p]));
  const creators = new Map(
    team.members.flatMap((m) => {
      const person = shown.get(m.id);
      return m.email !== '' && person !== undefined ? [[m.email, person] as const] : [];
    }),
  );
  return events.flatMap((event) =>
    owners(event, names, creators).map((person) => ({
      person: person.id,
      from: event.first,
      to: event.last,
      note: event.summary.trim(),
      hours: event.hours === null ? null : roundHalfEven(Math.min(event.hours, person.norm / WORKING_DAYS), 2),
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
