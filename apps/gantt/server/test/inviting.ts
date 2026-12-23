// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Invitations in memory for the tests: the store, and a copy owned by Dana who invites, its secrets counting up
 * (`secret-1`, its digest `sha:secret-1`) and its clock standing still.
 *
 * @remarks
 * Pinned by `test/smoke/inviting.test.ts`.
 */
import { createHash } from 'node:crypto';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { InvitationService } from '../src/application/invitations.ts';
import type { InvitationsStore, SentInvitation } from '../src/application/ports.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import type { Invitee, KeptInvitation } from '../src/domain/invitation.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';
import { MemoryBelonging } from './memoryWorkspaces.ts';
import { MemoryMembers, openKeptCopy, type MemoryCopy } from './copying.ts';
import { makeEmail } from './factories.ts';

/** Omar as Dana types him: a member. */
export function makeInvitee(over: Partial<Invitee> = {}): Invitee {
  return { name: 'Omar Reed', email: makeEmail('omar'), role: 'member', ...over };
}

/** Omar's open invitation into Acme, sent by Dana, running out at the second 2000. */
export function makeKeptInvitation(over: Partial<KeptInvitation> = {}): KeptInvitation {
  return {
    ...makeInvitee(),
    ...{ workspace: { id: 'workspace-1', name: 'Acme' }, by: 'Dana', expiresAt: 2000 },
    ...{ isUsed: false, isWithdrawn: false, state: 'invited' },
    ...over,
  };
}

/** The SHA-256 of a link's token, as an invitation is kept by. */
export function digestOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Omar invited by Dana as finance with this token, till the second 2,000,000,000. */
export function makeSentInvitation(token: string): SentInvitation {
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', state: 'invited' });
  const change = { member, by: makeEmail(), note: 'Invited by a link' };
  return { digest: digestOf(token), name: 'Omar Reed', byName: 'Dana', expiresAt: 2_000_000_000, change };
}

/** An invitation in memory: as sent, its workspace, and what became of it. */
interface Held {
  readonly workspace: string;
  readonly sent: SentInvitation;
  end: 'used' | 'withdrawn' | null;
}

/** The invitations in memory, over the members and who belongs where; each call all at once, as a transaction is. */
export class MemoryInvitations implements InvitationsStore {
  /** Every invitation sent, in order. */
  readonly held: Held[] = [];
  /** What happens just before the next write, once: another request that got there first. */
  meanwhile: (() => Promise<void>) | null = null;
  readonly #members: MemoryMembers;
  readonly #belonging: MemoryBelonging;

  /** Over these members and who belongs where. */
  constructor(members: MemoryMembers, belonging = new MemoryBelonging()) {
    this.#members = members;
    this.#belonging = belonging;
  }

  /** The member and the invitation kept, unless the member is in; the one open before withdrawn. */
  async send(workspace: string, sent: SentInvitation): Promise<boolean> {
    await this.#interrupted();
    const { email } = sent.change.member;
    if ((await this.#member(workspace, email))?.state === 'active') return false;
    await this.#members.keep(workspace, sent.change);
    const open = this.held.find((one) => one.sent.change.member.email === email && one.end === null);
    if (open !== undefined) open.end = 'withdrawn';
    this.held.push({ workspace, sent, end: null });
    return true;
  }

  /** The invitation with this digest, its member as kept now. */
  async withDigest(digest: string): Promise<KeptInvitation | null> {
    const found = this.held.find((one) => one.sent.digest === digest);
    if (found === undefined) return null;
    const { workspace, sent, end } = found;
    const { email, role } = sent.change.member;
    const member = await this.#member(workspace, email);
    return {
      ...{ workspace: { id: workspace, name: 'Acme' }, email, name: sent.name, by: sent.byName },
      ...{ role: member?.role ?? role, state: member?.state ?? 'left', expiresAt: sent.expiresAt },
      ...{ isUsed: end === 'used', isWithdrawn: end === 'withdrawn' },
    };
  }

  /** The invitation used up and its member in, when it is open. */
  async redeem(digest: string, now: number): Promise<boolean> {
    await this.#interrupted();
    const found = this.held.find((one) => one.sent.digest === digest);
    if (found === undefined) return false;
    const { workspace, sent } = found;
    const member = await this.#member(workspace, sent.change.member.email);
    if (found.end !== null || sent.expiresAt <= now || member?.state !== 'invited') return false;
    found.end = 'used';
    const { email } = member;
    await this.#members.keep(workspace, { member: { ...member, state: 'active' }, by: email, note: 'Joined' });
    this.#belonging.theirs.set(email, [workspace]);
    return true;
  }

  /** What a test has happen in between, once. */
  async #interrupted(): Promise<void> {
    const happens = this.meanwhile;
    this.meanwhile = null;
    await happens?.();
  }

  /** The member kept in the workspace with this email. */
  async #member(workspace: string, email: string): Promise<WorkspaceMember | undefined> {
    return (await this.#members.kept(workspace)).find((member) => member.email === email);
  }
}

/** Inviting into this team's workspace, its members kept here, nobody invited yet. */
export function invitationsIn(team: TeamAccess, members: MemoryMembers): InvitationService {
  const [store, moment] = [new MemoryInvitations(members), new StoppedMoment()];
  return new InvitationService({ team, store, secrets: new CountingSecrets(), moment });
}

/** A copy whose workspace Acme is Dana's, and inviting into it, with each part to look into. */
interface Inviting {
  readonly memory: MemoryCopy;
  readonly members: MemoryMembers;
  readonly store: MemoryInvitations;
  readonly moment: StoppedMoment;
  readonly team: TeamAccess;
  readonly invitations: InvitationService;
}

/** Dana's copy, and inviting into it. */
export async function makeInviting(): Promise<Inviting> {
  const memory = await openKeptCopy();
  await memory.copy.enter(makeEmail());
  const members = new MemoryMembers();
  const team = new TeamAccess(memory.copy, members);
  const store = new MemoryInvitations(members, memory.belonging);
  const moment = new StoppedMoment();
  const invitations = new InvitationService({ team, store, secrets: new CountingSecrets(), moment });
  return { memory, members, store, moment, team, invitations };
}
