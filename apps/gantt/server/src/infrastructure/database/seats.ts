// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who is in each of many workspaces, and which keeping each is at, in the database: one statement a table, however many. */
import type { WorkspaceMember } from '@vikha/domain';
import type { ListedRead, SeatsStore } from '../../application/listPorts.ts';
import { memberOf } from './memberRows.ts';
import { DbStore, isWorkspaceId } from './queries.ts';
import { rolesRead } from './roleRows.ts';
import { KEEPING } from './sealedRow.ts';
import { KEPT_TEAM, teamKept } from './team.ts';
import { lastAmong } from './visits.ts';

/** A row of a workspace, which names the one it is of. */
interface OfWorkspace {
  readonly workspace_id: string;
}

/** What is read of each workspace's rows, by its id; one with no row is left out. */
function byWorkspace<Row extends OfWorkspace, Read>(
  rows: readonly Row[],
  read: (theirs: readonly Row[]) => Read,
): ReadonlyMap<string, Read> {
  const each = Map.groupBy(rows, (row) => row.workspace_id);
  return new Map([...each].map(([id, theirs]) => [id, read(theirs)]));
}

/** The seats of the workspaces in the database. */
export class DbSeats extends DbStore implements SeatsStore {
  /** What the person's list reads of these workspaces, by their ids; one there is not is left out. */
  async among(workspaces: readonly string[], email: string): Promise<ReadonlyMap<string, ListedRead>> {
    const ids = workspaces.filter(isWorkspaceId);
    if (ids.length === 0) return new Map();
    const kept = await this.db
      .selectFrom('workspaces')
      .select(['id', KEEPING.as('keeping'), KEPT_TEAM.as('team')])
      .where('id', 'in', ids)
      .execute();
    const [members, roles] = [await this.#members(ids), await this.#roles(ids)];
    const days = await lastAmong(this.db, ids, email);
    return new Map(
      kept.map(({ id, keeping, team }) => {
        const seats = { team: teamKept(team), members: members.get(id) ?? [], roles: roles.get(id) ?? [] };
        return [id, { keeping, ...seats, lastIn: days.get(id) ?? null }];
      }),
    );
  }

  /** The members of each of these workspaces, by its id, each one's by email. */
  async #members(ids: readonly string[]): Promise<ReadonlyMap<string, readonly WorkspaceMember[]>> {
    const rows = await this.db
      .selectFrom('workspace_members')
      .select(['workspace_id', 'email', 'person', 'role', 'access', 'state'])
      .where('workspace_id', 'in', ids)
      .orderBy('email')
      .execute();
    return byWorkspace(rows, (theirs) => theirs.map(memberOf));
  }

  /** The roles of each of these workspaces, by its id; what of one is not known is told where the workspace is served. */
  async #roles(ids: readonly string[]): Promise<ReadonlyMap<string, ListedRead['roles']>> {
    const roles = this.db.selectFrom('workspace_roles').where('workspace_id', 'in', ids).orderBy('key');
    const rows = await roles.select(['workspace_id', 'key', 'name', 'can', 'is_client', 'made_from']).execute();
    return byWorkspace(rows, (theirs) => rolesRead(theirs).map(({ role }) => role));
  }
}
