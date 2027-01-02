// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team kept in its workspace: its people, their norms and the time zone, read as the domain's team.
 */
import { sql, type Kysely } from 'kysely';
import type { TeamSource } from '../../application/ports.ts';
import { teamFrom, type Team } from '../../domain/team.ts';
import { TEAM } from '../parse.ts';
import { DbStore } from './queries.ts';
import type { Database } from './schema.ts';

/** The team as a workspace's row holds it, of its settings alone: null when they hold none. */
export const KEPT_TEAM = sql`settings -> 'team'`;

/** The team read of a workspace's row; nobody when it holds none yet. */
export function teamKept(team: unknown): Team {
  return teamFrom(TEAM.nullable().parse(team) ?? {});
}

/** The team as it was read, and the version of the workspace's row it was read of. */
interface HeldTeam {
  readonly version: string;
  readonly team: Team;
}

/** Which version of the workspace's row is there: its place and the transaction that wrote it, so that each write moves it. */
const VERSION = sql<string>`concat_ws(' ', workspaces.ctid, workspaces.xmin)`;

/** The team of one workspace in the database. */
export class DbTeam extends DbStore implements TeamSource {
  readonly #workspace: string;
  #held: HeldTeam | null = null;

  /** The team of the workspace with this id. */
  constructor(db: Kysely<Database>, workspace: string) {
    super(db);
    this.#workspace = workspace;
  }

  /**
   * The team as it is kept now; nobody when the workspace holds none yet.
   *
   * @remarks
   * Every request asks for it, a few times each, so it is brought once and again only when the workspace was written
   * since; never the settings beside it, which hold the workspace's picture.
   */
  async read(): Promise<Team> {
    const held = this.#held;
    const written = sql`CASE WHEN ${VERSION} IS DISTINCT FROM ${held?.version ?? null} THEN ${KEPT_TEAM} END`;
    const now = await this.db
      .selectFrom('workspaces')
      .where('id', '=', this.#workspace)
      .select([VERSION.as('version'), written.as('team')])
      .executeTakeFirstOrThrow();
    if (held?.version === now.version) return held.team;
    const team = teamKept(now.team);
    this.#held = { version: now.version, team };
    return team;
  }
}
