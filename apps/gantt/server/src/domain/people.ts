// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The people on the chart and the days the team's list marks away: the team of config.toml, plus anyone else the tasks
 * name.
 *
 * @remarks
 * The task source names only people, never an app account. What the team's calendar says of them is taken into the time
 * off kept in Vikha (`takingIn.ts`).
 */
import type { GanttPerson, TimeOffEntry } from '@vikha/domain';
import { byKeys, byText } from './days.ts';
import type { SourcedTask } from './tasks.ts';
import { byId, DEFAULT_WEEK_HOURS, type Team } from './team.ts';
import { filled } from './values.ts';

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

/**
 * Every person the tasks name (assignees and authors of changes), id to name; a later mention wins, but one by the id
 * alone, as a task kept in Vikha makes it, only where there is no other.
 */
function namesOn(tasks: readonly SourcedTask[]): Map<string, string> {
  const said = tasks.flatMap(({ people }) => people);
  const named = said.filter(({ id, name }) => id !== name);
  return new Map([...said, ...named].map(({ id, name }) => [id, name]));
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

/** The days the team's list marks away, by first day and person. */
export function daysAway(team: Team, everyone: readonly GanttPerson[]): TimeOffEntry[] {
  const members = byId(team);
  const away = everyone.flatMap((p) =>
    (members.get(p.id)?.away ?? []).map(([from, to]) => ({ person: p.id, from, to, note: 'Day off', hours: null })),
  );
  return away.sort(byKeys((t) => [t.from, t.person]));
}
