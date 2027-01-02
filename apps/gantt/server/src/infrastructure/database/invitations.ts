// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations into the workspaces in the database, each by the SHA-256 of its token, or by its workspace and
 * address.
 *
 * @remarks
 * Sending and joining both lock the invited member's row first, so of a new link and a join with the old one, or of
 * two joins at once, one goes first and the other reads what it left (Read Committed gives each statement what was
 * committed before it). A moment crosses the port as seconds since the epoch and is kept as timestamptz.
 */
import {
  sql,
  type Kysely,
  type RawBuilder,
  type Transaction,
  type UpdateQueryBuilder,
  type UpdateResult,
} from 'kysely';
import type { WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import { InvitationService } from '../../application/invitations.ts';
import type { InvitationsStore, SentInvitation } from '../../application/ports.ts';
import type { TeamAccess } from '../../application/teamAccess.ts';
import type { KeptInvitation, WaitingInvitation } from '../../domain/invitation.ts';
import { roleInvited } from '../../domain/rolesTold.ts';
import { NodeSecrets, SystemMoment } from '../secrets.ts';
import { tellChanged } from './changes.ts';
import { MEMBER_ROW } from './memberRows.ts';
import { seatKept } from './members.ts';
import { DbStore, isWorkspaceId, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';

/** An invitation's row as read, with its workspace and its member's email, role, the name of a role of the workspace's own, and state. */
const ROW = MEMBER_ROW.pick({ email: true, role: true, state: true }).extend({
  workspace: z.object({ id: z.string(), name: z.string() }),
  isUsed: z.boolean(),
  isWithdrawn: z.boolean(),
  expiresAt: z.number(),
  name: z.string(),
  by: z.string(),
  roleName: z.string().nullable(),
});

/** An open invitation's row as its person's list reads it. */
const WAITING = ROW.pick({ email: true, workspace: true, by: true }).extend({ logo: z.string().nullable() });

/** Whether nobody joined with the invitation of the row and none took its place. */
const IS_OPEN = sql<boolean>`used_at IS NULL AND withdrawn_at IS NULL`;

/** What an invitation is used up by: which rows of the members and of the invitations it is about. */
interface UsedBy {
  readonly member: RawBuilder<boolean>;
  readonly invitation: RawBuilder<boolean>;
}

/** The invitation with this digest, and the member it is for. */
function byDigest(digest: string): UsedBy {
  const member = sql<boolean>`(workspace_id, email) = (SELECT i.workspace_id, i.email FROM workspace_invitations AS i
    WHERE i.token_hash = ${digest})`;
  return { member, invitation: sql<boolean>`token_hash = ${digest}` };
}

/** The invitations of this workspace to this address, and the member they are for. */
function byAddress(workspace: string, email: string): UsedBy {
  const theirs = sql<boolean>`workspace_id = ${scopeFor(workspace)} AND email = ${email}`;
  return { member: theirs, invitation: theirs };
}

/** This second of the epoch as the database's moment. */
function momentAt(seconds: number): RawBuilder<string> {
  return sql<string>`to_timestamp(${seconds})`;
}

/** Whether the invitation of the row waits for this address at this second, its member not in yet. */
function waitingFor(email: string, now: number): RawBuilder<boolean> {
  return sql<boolean>`i.email = ${email} AND ${IS_OPEN} AND i.expires_at > ${momentAt(now)} AND m.state = 'invited'`;
}

/** Which of the invitations asked for are read, and what of their workspaces. */
interface Reading {
  /** With the workspace's icon, a few hundred kilobytes at the most. */
  readonly isShown: boolean;
  /** Only the last sent. */
  readonly isLast: boolean;
}

/** The open invitations' update that ends them this way, now. */
function ending(
  trx: Transaction<Database>,
  by: 'used_at' | 'withdrawn_at',
): UpdateQueryBuilder<Database, 'workspace_invitations', 'workspace_invitations', UpdateResult> {
  const now = sql<string>`now()`;
  return trx
    .updateTable('workspace_invitations')
    .set({ [by]: now, updated_at: now })
    .where(IS_OPEN);
}

/** The invitations of the workspaces in the database. */
export class DbInvitations extends DbStore implements InvitationsStore {
  /** Keep the invited member and the invitation, the one open before withdrawn: the member. */
  send(workspace: string, sent: SentInvitation): Promise<WorkspaceMember> {
    const { change } = sent;
    return this.db.transaction().execute(async (trx) => {
      const member = await seatKept(trx, workspace, { change, isSent: true });
      await ending(trx, 'withdrawn_at')
        .where('workspace_id', '=', workspace)
        .where('email', '=', member.email)
        .execute();
      const row = { workspace_id: workspace, token_hash: sent.digest, email: member.email, name: sent.name };
      const from = { invited_by: change.by, invited_by_name: sent.byName, expires_at: momentAt(sent.expiresAt) };
      await trx
        .insertInto('workspace_invitations')
        .values({ ...row, ...from })
        .execute();
      await tellChanged({ db: trx, scope: scopeFor(workspace) });
      return member;
    });
  }

  /** The invitation with this digest; null when none is kept. */
  withDigest(digest: string): Promise<KeptInvitation | null> {
    return this.#lastOf(sql<boolean>`i.token_hash = ${digest}`);
  }

  /** The last invitation of this workspace to this address; null when none is kept, or the id is not one. */
  lastTo(workspace: string, email: string): Promise<KeptInvitation | null> {
    if (!isWorkspaceId(workspace)) return Promise.resolve(null);
    return this.#lastOf(sql<boolean>`i.workspace_id = ${scopeFor(workspace)} AND i.email = ${email}`);
  }

  /** The invitations to this address open at this second, with the workspace and its icon, the last sent first. */
  async openTo(email: string, now: number): Promise<WaitingInvitation[]> {
    const rows = await this.#rows(waitingFor(email, now), { isShown: true, isLast: false });
    return rows.map((row) => WAITING.parse(row));
  }

  /** Whether any invitation to this address is open at this second. */
  async hasOpen(email: string, now: number): Promise<boolean> {
    const { rows } = await sql`SELECT i.id FROM workspace_invitations i
      JOIN workspace_members m ON m.workspace_id = i.workspace_id AND m.email = i.email
      WHERE ${waitingFor(email, now)} LIMIT 1`.execute(this.db);
    return rows.length > 0;
  }

  /** Use the invitation up and let its member in, both at once: false, and nothing changed, when it is not open. */
  redeem(digest: string, now: number): Promise<boolean> {
    return this.#usedUp(byDigest(digest), now);
  }

  /** As {@link redeem}, for the open invitation of this workspace to this address; false for an id that is not one. */
  redeemOpen(workspace: string, email: string, now: number): Promise<boolean> {
    return isWorkspaceId(workspace) ? this.#usedUp(byAddress(workspace, email), now) : Promise.resolve(false);
  }

  /** The last invitation sent of those this is true of; null when there is none. */
  async #lastOf(isAsked: RawBuilder<boolean>): Promise<KeptInvitation | null> {
    const [last] = await this.#rows(isAsked, { isShown: false, isLast: true });
    if (last === undefined) return null;
    const { roleName, ...kept } = ROW.parse(last);
    return { ...kept, role: roleInvited(kept.role, roleName) };
  }

  /** The invitations this is true of, each with its workspace and its member, the last sent first. */
  #rows(isAsked: RawBuilder<boolean>, { isShown, isLast }: Reading): Promise<unknown[]> {
    return this.db
      .selectFrom('workspace_invitations as i')
      .innerJoin('workspaces as w', 'w.id', 'i.workspace_id')
      .innerJoin('workspace_members as m', (on) =>
        on.onRef('m.workspace_id', '=', 'i.workspace_id').onRef('m.email', '=', 'i.email'),
      )
      .leftJoin('workspace_roles as r', (on) =>
        on.onRef('r.workspace_id', '=', 'm.workspace_id').onRef('r.key', '=', 'm.role'),
      )
      .select(['i.email', 'i.name', 'i.invited_by_name as by', 'm.role', 'm.state', 'r.name as roleName'])
      .select([
        sql`json_build_object('id', w.id, 'name', w.name)`.as('workspace'),
        sql<number>`extract(epoch FROM i.expires_at)::float8`.as('expiresAt'),
        sql<boolean>`i.used_at IS NOT NULL`.as('isUsed'),
        sql<boolean>`i.withdrawn_at IS NOT NULL`.as('isWithdrawn'),
      ])
      .$if(isShown, (rows) => rows.select(sql<string | null>`w.settings->>'logo'`.as('logo')))
      .where(isAsked)
      .orderBy('i.created_at', 'desc')
      .$if(isLast, (rows) => rows.limit(1))
      .execute();
  }

  /** Use up the open invitation found by this and let its member in, in one transaction: false when none is open. */
  #usedUp(by: UsedBy, now: number): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const member = await trx
        .selectFrom('workspace_members')
        .select(['id', 'workspace_id', 'email'])
        .where(by.member)
        .where('state', '=', 'invited')
        .forUpdate()
        .executeTakeFirst();
      if (member === undefined) return false;
      const used = await ending(trx, 'used_at')
        .where(by.invitation)
        .where('expires_at', '>', momentAt(now))
        .returning('id')
        .executeTakeFirst();
      if (used === undefined) return false;
      const joined = { joined_at: sql<string>`now()`, updated_at: sql<string>`now()` };
      await trx
        .updateTable('workspace_members')
        .set({ state: 'active', ...joined, changed_by: member.email, change_note: 'Joined by an invitation' })
        .where('id', '=', member.id)
        .where('workspace_id', '=', member.workspace_id)
        .execute();
      await tellChanged({ db: trx, scope: scopeFor(member.workspace_id) });
      return true;
    });
  }
}

/** Inviting into the workspace this team is of, and joining any, over the database. */
export function invitationsOver(db: Kysely<Database>, team: TeamAccess): InvitationService {
  const [secrets, moment] = [new NodeSecrets(), new SystemMoment()];
  return new InvitationService({ team, store: new DbInvitations(db), secrets, moment });
}
