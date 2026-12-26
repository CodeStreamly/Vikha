// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team: the workspace keeps the one list of people, norms and aliases, in the shape of the team file.
 *
 * @remarks
 * The team file (config.toml, `TEAM_FILE`) is moved into the workspace on the first start. `[[person]]` `account` is the person's id (their account in the task
 * source); `name` and `aliases` are the names shown and the names a time off title may use; `email` is their work calendar account (a
 * time off event naming nobody belongs to whoever created it); `week_hours` (40 by default) is the weekly norm;
 * `away` adds days off; `timezone` is where «today» is counted.
 */
import { dayRange } from './timeOff.ts';

/** A person as the team's list keeps them, a `[[person]]` of config.toml, as far as the chart reads it. */
export interface TeamPerson {
  name: string;
  account: string;
  week_hours?: number | undefined;
  aliases?: string[] | undefined;
  email?: string | undefined;
  away?: string[] | undefined;
}

/** config.toml, as far as the chart reads it. */
export interface TeamToml {
  timezone?: string | undefined;
  not_checked?: string[] | undefined;
  person?: TeamPerson[] | undefined;
}

/** A person of the team. */
interface Member {
  /** Their account in the task source. */
  readonly id: string;
  readonly name: string;
  readonly weekHours: number;
  readonly aliases: readonly string[];
  /** Their work calendar account, lower case; empty when not given. */
  readonly email: string;
  readonly away: readonly (readonly [string, string])[];
}

/** The team and the time zone its days are counted in. */
export interface Team {
  readonly timezone: string;
  readonly members: readonly Member[];
}

/** The hours of a week when config.toml gives none. */
export const DEFAULT_WEEK_HOURS = 40;

/** Every name a person goes by: their name, then their aliases. */
export function namesOf(member: Member): readonly string[] {
  return [member.name, ...member.aliases];
}

/** The team's members by their id. */
export function byId(team: Team): ReadonlyMap<string, Member> {
  return new Map(team.members.map((member) => [member.id, member]));
}

/** The id of the member whose work account is this email, its case ignored; null when nobody's is. */
export function memberByEmail(team: Team, email: string): string | null {
  const wanted = email.toLowerCase();
  return wanted === '' ? null : (team.members.find((member) => member.email === wanted)?.id ?? null);
}

/**
 * The people of config.toml, already validated.
 *
 * @throws RangeError naming the person when a day is wrong.
 *
 * @knownIssue defect - a workspace that sets no time zone counts its days on Kyiv time (#731)
 */
export function teamFrom(raw: TeamToml): Team {
  const members = (raw.person ?? []).map((person): Member => ({
    id: person.account,
    name: person.name,
    weekHours: person.week_hours ?? DEFAULT_WEEK_HOURS,
    aliases: person.aliases ?? [],
    email: (person.email ?? '').toLowerCase(),
    away: (person.away ?? []).map((value) => dayRange(person.name, value)),
  }));
  return { timezone: raw.timezone ?? 'Europe/Kyiv', members };
}
