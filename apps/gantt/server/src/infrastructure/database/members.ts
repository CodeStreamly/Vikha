// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's members in the database, and the roles it keeps.
 *
 * @remarks
 * One row per person whose role or rights were set, who was invited or who left, by their email, with who changed it
 * last and why. The owner is never a row: the workspace's settings name it.
 */
import { ACCESS_AREAS, workspaceMember, type Role, type WorkspaceMember } from '@vikha/domain';
import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import { z } from 'zod';
import type { MembersStore, SeatChange, SeatsKept } from '../../application/ports.ts';
import { endedWithPerson, personTurns } from './agentEnds.ts';
import { changing } from './changes.ts';
import { rolesRead } from './keptRoles.ts';
import { DbStore, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';
import { takeMembersTurn } from './workspaceRow.ts';

/** A level of an area. */
const LEVEL = z.enum(['none', 'view', 'edit']);

/** The areas and projects changed by hand, as kept. */
const ACCESS = z
  .object({
    areas: z.partialRecord(z.enum(ACCESS_AREAS), LEVEL).optional(),
    projects: z.union([z.literal('all'), z.array(z.string())]).optional(),
  })
  .strict();

/** A row as read. */
export const MEMBER_ROW = z.object({
  email: z.string(),
  person: z.string().nullable(),
  role: z.enum(['manager', 'member', 'finance', 'client']),
  access: ACCESS,
  state: z.enum(['invited', 'active', 'left']),
});

/** What a change to a member writes. */
interface MemberRow extends Pick<WorkspaceMember, 'email' | 'person' | 'role' | 'state'> {
  readonly workspace_id: string;
  readonly access: string;
  readonly changed_by: string;
  readonly change_note: string;
  /** When they were invited, for a change that invites them. */
  readonly invited_at?: RawBuilder<string>;
}

/** The rows of the workspace's members, by email, each as kept and whether its person ever came in. */
async function rowsOf(db: Kysely<Database>, workspace: string): Promise<[WorkspaceMember, boolean][]> {
  const rows = await db
    .selectFrom('workspace_members')
    .select(['email', 'person', 'role', 'access', 'state'])
    .select(sql<boolean>`joined_at IS NOT NULL OR invited_at IS NULL`.as('came'))
    .where('workspace_id', '=', workspace)
    .orderBy('email')
    .execute();
  return rows.map(({ came, ...row }) => [workspaceMember(MEMBER_ROW.parse(row)), came]);
}

/**
 * The workspace's seats as one of them, by its address, is judged: nobody changes that one, or who is in the workspace,
 * until this transaction ends.
 *
 * @remarks
 * The workspace's row comes first, so an address with no row waits its turn too; an invitation being accepted holds the
 * member's row alone. The seats are read once both are held: a statement sees what was committed before it began
 * (PostgreSQL 17, Read Committed).
 */
async function seatsHeld(trx: Transaction<Database>, workspace: string, email: string): Promise<SeatsKept> {
  await takeMembersTurn({ db: trx, scope: scopeFor(workspace) });
  await trx
    .selectFrom('workspace_members')
    .select('id')
    .where('workspace_id', '=', workspace)
    .where('email', '=', email)
    .forUpdate()
    .execute();
  const rows = await rowsOf(trx, workspace);
  const hasComeIn = rows.some(([member, came]) => came && member.email === email);
  return { members: rows.map(([member]) => member), hasComeIn };
}

/** The moment a row keeps when its member is invited: now, for one not invited before or invited anew. */
function invitedNow(isInvited: boolean): Pick<MemberRow, 'invited_at'> {
  return isInvited ? { invited_at: sql<string>`now()` } : {};
}

/**
 * Keep the seat as the change judges it, in place of the one kept with the address: the member kept; `isSent` for one
 * whose invitation goes out with it.
 */
export async function seatKept(
  trx: Transaction<Database>,
  workspace: string,
  { change, isSent }: { readonly change: SeatChange; readonly isSent: boolean },
): Promise<WorkspaceMember> {
  const seats = await seatsHeld(trx, workspace, change.email);
  const member = change.judge(seats);
  const was = seats.members.find(({ email }) => email === member.email);
  const isInvited = member.state === 'invited' && (isSent || was?.state !== 'invited');
  const { email, person, role, state } = member;
  const row: MemberRow = {
    ...{ workspace_id: workspace, email, person, role, state, access: JSON.stringify(member.access) },
    ...{ changed_by: change.by, change_note: change.note, ...invitedNow(isInvited) },
  };
  await trx
    .insertInto('workspace_members')
    .values(row)
    .onConflict((on) => on.columns(['workspace_id', 'email']).doUpdateSet({ ...row, updated_at: sql<string>`now()` }))
    .execute();
  return member;
}

/** The members of the workspaces in the database, and their roles. */
export class DbMembers extends DbStore implements MembersStore {
  readonly #say: (line: string) => void;
  readonly #said = new Set<string>();

  /** The store over this database, which tells what it reads and does not know, each once. */
  constructor(db: Kysely<Database>, say: (line: string) => void) {
    super(db);
    this.#say = say;
  }

  /** The workspace's kept members, by email. */
  async kept(workspace: string): Promise<WorkspaceMember[]> {
    return (await rowsOf(this.db, workspace)).map(([member]) => member);
  }

  /** The roles the workspace changed or made, by their ids; what one opens that is not known is left out and told. */
  async roles(workspace: string): Promise<Role[]> {
    const rows = await this.db
      .selectFrom('workspace_roles')
      .select(['key', 'name', 'can', 'is_client', 'made_from'])
      .orderBy('key')
      .where('workspace_id', '=', workspace)
      .execute();
    const read = rolesRead(rows);
    for (const { role, unknown } of read) {
      if (unknown.length > 0) this.#tell(`the role ${role.id} opens what is not known here: ${unknown.join(', ')}`);
    }
    return read.map(({ role }) => role);
  }

  /** Tell the line, unless it was told already: the roles are read at every request. */
  #tell(line: string): void {
    if (this.#said.has(line)) return;
    this.#said.add(line);
    this.#say(line);
  }

  /**
   * Keep the seat as the change judges it, in place of the one kept with the address, saying who and why.
   *
   * @remarks
   * One who left takes the AI clients they let into the workspace out of it, so joining again opens it to none of them.
   * The turns of those clients come before the workspace, as in every write of theirs (`agentTurns.ts`).
   */
  change(workspace: string, change: SeatChange): Promise<WorkspaceMember> {
    return changing({ db: this.db, scope: scopeFor(workspace) }, async (trx) => {
      await personTurns(trx, workspace, change.email);
      const member = await seatKept(trx, workspace, { change, isSent: false });
      if (member.state === 'left') await endedWithPerson(trx, workspace, member.email);
      return member;
    });
  }
}
