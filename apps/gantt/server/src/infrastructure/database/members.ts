// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's members in the database, and the roles it keeps.
 *
 * @remarks
 * One row per person whose role or rights were set, who was invited or who left, by their email, with who changed it
 * last and why. The owner is never a row: the workspace's settings name it.
 */
import type { WorkspaceMember } from '@vikha/domain';
import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import type { MembersStore, SeatChange, SeatsKept } from '../../application/ports.ts';
import { endedWithPerson, personTurns } from './agentEnds.ts';
import { changing } from './changes.ts';
import { DbRoles, rolesIn } from './keptRoles.ts';
import { rowsOf } from './memberRows.ts';
import { DbStore, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';
import { takeMembersTurn } from './workspaceRow.ts';

/** What a change to a member writes. */
interface MemberRow extends Pick<WorkspaceMember, 'email' | 'person' | 'role' | 'state'> {
  readonly workspace_id: string;
  readonly access: string;
  readonly changed_by: string;
  readonly change_note: string;
  /** When they were invited, for a change that invites them. */
  readonly invited_at?: RawBuilder<string>;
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
  const [rows, roles] = [await rowsOf(trx, workspace), await rolesIn(trx, workspace)];
  const hasComeIn = rows.some(([member, came]) => came && member.email === email);
  return { members: rows.map(([member]) => member), roles: roles.map(({ role }) => role), hasComeIn };
}

/** The moment a row keeps when its member is invited: now, for one not invited before or invited anew. */
function invitedNow(isInvited: boolean): Pick<MemberRow, 'invited_at'> {
  return isInvited ? { invited_at: sql<string>`now()` } : {};
}

/** The moment the member of a kept row first came in, for one invited anew who had: with no moment kept, the row's own. */
function cameBefore(hasComeIn: boolean): { readonly joined_at?: RawBuilder<string> } {
  const joined = sql<string>`coalesce(workspace_members.joined_at, workspace_members.created_at)`;
  return hasComeIn ? { joined_at: joined } : {};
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
  const kept = { ...row, ...cameBefore(isInvited && seats.hasComeIn), updated_at: sql<string>`now()` };
  await trx
    .insertInto('workspace_members')
    .values(row)
    .onConflict((on) => on.columns(['workspace_id', 'email']).doUpdateSet(kept))
    .execute();
  return member;
}

/** The members of the workspaces in the database, and their roles. */
export class DbMembers extends DbStore implements MembersStore {
  /** The roles the workspaces keep. */
  readonly roles: DbRoles;

  /** The store over this database, which tells what it reads of a role and does not know, each once. */
  constructor(db: Kysely<Database>, say: (line: string) => void) {
    super(db);
    this.roles = new DbRoles(db, say);
  }

  /** The workspace's kept members, by email. */
  async kept(workspace: string): Promise<WorkspaceMember[]> {
    return (await rowsOf(this.db, workspace)).map(([member]) => member);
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
