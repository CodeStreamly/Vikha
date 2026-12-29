// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The roles the workspaces keep, in the database: read, and changed one at a time with the seats of who has them.
 *
 * @remarks
 * A change of a role and a change of a member take one turn, on the workspace's row, so each is judged on what the other
 * left: a role is not removed while somebody is given it. A change ends no client's grant: what an agent may do is read
 * from its person's rights at each call, and nobody leaves the workspace by a role.
 */
import type { Role, WorkspaceMember } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import type { RoleChange, RolesStore } from '../../application/ports.ts';
import type { RoleChanged } from '../../domain/changingRoles.ts';
import { changing } from './changes.ts';
import { rowsOf } from './memberRows.ts';
import { DbStore, scopeFor, type In } from './queries.ts';
import { rolesRead, type RoleRead } from './roleRows.ts';
import type { Database } from './schema.ts';
import { takeMembersTurn } from './workspaceRow.ts';

/** The roles of the workspace as they stand, each with what of it is not known, by their ids. */
export async function rolesIn(db: Kysely<Database>, workspace: string): Promise<RoleRead[]> {
  const rows = await db
    .selectFrom('workspace_roles')
    .select(['key', 'name', 'can', 'is_client', 'made_from'])
    .orderBy('key')
    .where('workspace_id', '=', workspace)
    .execute();
  return rolesRead(rows);
}

/**
 * Hold every seat of the workspace until this transaction ends, one after another by email.
 *
 * @remarks
 * A project its maker makes opens itself on their seat with no turn taken (`makerAccess.ts`). The seats are read once
 * they are held, so what they are written over is what that left (PostgreSQL 17, Read Committed).
 */
async function holdSeats({ db, scope }: In): Promise<void> {
  await db
    .selectFrom('workspace_members')
    .select('id')
    .where('workspace_id', '=', scope)
    .orderBy('email')
    .forUpdate()
    .execute();
}

/** Write the role over the one kept with its id. */
async function writeRole({ db, scope }: In, { id, name, can, client, from }: Role): Promise<void> {
  const row = { name, can: JSON.stringify(can), is_client: client === true, made_from: from ?? null };
  await db
    .insertInto('workspace_roles')
    .values({ ...row, workspace_id: scope, key: id })
    .onConflict((on) => on.columns(['workspace_id', 'key']).doUpdateSet({ ...row, updated_at: sql<string>`now()` }))
    .execute();
}

/** Take the role of this id out of the workspace; nothing for one that is not kept. */
async function dropRole({ db, scope }: In, id: string): Promise<void> {
  await db.deleteFrom('workspace_roles').where('workspace_id', '=', scope).where('key', '=', id).execute();
}

/** Write the role and the access of these members over those kept, in one statement. */
async function writeMoved({ db, scope }: In, moved: readonly WorkspaceMember[], by: string): Promise<void> {
  const rows = sql`unnest(${moved.map(({ email }) => email)}::text[], ${moved.map(({ role }) => role)}::text[],
      ${moved.map(({ access }) => JSON.stringify(access))}::text[]) AS moved (email, role, access)`;
  await sql`UPDATE workspace_members SET role = moved.role, access = moved.access::jsonb, changed_by = ${by},
      change_note = 'Their role was removed', updated_at = now()
    FROM ${rows} WHERE workspace_members.workspace_id = ${scope} AND workspace_members.email = moved.email`.execute(db);
}

/** Write the line of the change in the history of the workspace's roles, with the role and its people as they were. */
async function writeLine(
  { db, scope }: In,
  { by, agent, action, summary, comment }: RoleChange,
  { role, was, moved }: RoleChanged,
): Promise<void> {
  const removed = { moved_to: moved[0]?.role ?? null, holders: JSON.stringify(moved.map(({ email }) => email)) };
  const people = action === 'role.remove' ? removed : {};
  await db
    .insertInto('workspace_role_log')
    .values({
      ...{ workspace_id: scope, role: role.id, by_person: by, agent, action, summary, comment },
      ...{ role_before: was === null ? null : JSON.stringify(was), ...people },
    })
    .execute();
}

/** The roles of the workspaces in the database. */
export class DbRoles extends DbStore implements RolesStore {
  readonly #say: (line: string) => void;
  readonly #said = new Set<string>();

  /** The store over this database, which tells what it reads and does not know, each once. */
  constructor(db: Kysely<Database>, say: (line: string) => void) {
    super(db);
    this.#say = say;
  }

  /** The roles the workspace changed or made, by their ids; what one opens that is not known is left out and told. */
  async kept(workspace: string): Promise<Role[]> {
    const read = await rolesIn(this.db, workspace);
    for (const { role, unknown } of read) {
      if (unknown.length > 0) this.#tell(`the role ${role.id} opens what is not known here: ${unknown.join(', ')}`);
    }
    return read.map(({ role }) => role);
  }

  /** Keep the change as it is judged on the roles and the members kept then, its people and its line with it. */
  change(workspace: string, change: RoleChange): Promise<Role> {
    const scope = scopeFor(workspace);
    return changing({ db: this.db, scope }, async (trx) => {
      const at = { db: trx, scope };
      await takeMembersTurn(at);
      await holdSeats(at);
      const [read, seats] = [await rolesIn(trx, workspace), await rowsOf(trx, workspace)];
      const changed = change.judge({ roles: read.map(({ role }) => role), members: seats.map(([member]) => member) });
      const { role, isKept, moved } = changed;
      await (isKept ? writeRole(at, role) : dropRole(at, role.id));
      await writeMoved(at, moved, change.by);
      await writeLine(at, change, changed);
      return role;
    });
  }

  /** Tell the line, unless it was told already: the roles are read at every request. */
  #tell(line: string): void {
    if (this.#said.has(line)) return;
    this.#said.add(line);
    this.#say(line);
  }
}
