// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team kept in its workspace: its people, their norms and the time zone, read as the domain's team.
 */
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { TeamSource } from '../../application/ports.ts';
import { teamFrom, type Team } from '../../domain/team.ts';
import { TEAM } from '../parse.ts';
import { DbStore } from './queries.ts';
import type { Database } from './schema.ts';

/** The part of a workspace's settings that holds its team. */
const WITH_TEAM = z.object({ team: TEAM.optional() });

/** The team of one workspace in the database. */
export class DbTeam extends DbStore implements TeamSource {
  readonly #workspace: string;

  /** The team of the workspace with this id. */
  constructor(db: Kysely<Database>, workspace: string) {
    super(db);
    this.#workspace = workspace;
  }

  /** The team as it is kept now; nobody when the workspace holds none yet. */
  async read(): Promise<Team> {
    const { settings } = await this.db
      .selectFrom('workspaces')
      .where('id', '=', this.#workspace)
      .select('settings')
      .executeTakeFirstOrThrow();
    return teamFrom(WITH_TEAM.parse(settings).team ?? {});
  }
}
