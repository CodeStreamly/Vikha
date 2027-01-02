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
import type { InvitationsStore, SeatsKept, SentInvitation } from '../src/application/ports.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import type { Invitee, KeptInvitation, WaitingInvitation } from '../src/domain/invitation.ts';
import { roleInvited } from '../src/domain/rolesTold.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';
import { MemoryBelonging } from './memoryWorkspaces.ts';
import { openKeptCopy, type MemoryCopy } from './copying.ts';
import { MemoryMembers } from './memoryMembers.ts';
import { makeEmail } from './factories.ts';

/** Who is invited: their name and their address. */
type Named = Pick<Invitee, 'email' | 'name'>;

/** Omar as Dana types him: given a member's access. */
export function makeInvitee(over: Partial<Invitee> = {}): Invitee {
  return { name: 'Omar Reed', email: makeEmail('omar'), given: { role: 'member', access: {} }, ...over };
}

/** Omar's open invitation into Acme, sent by Dana, running out at the second 2000. */
export function makeKeptInvitation(over: Partial<KeptInvitation> = {}): KeptInvitation {
  return {
    ...{ name: 'Omar Reed', email: makeEmail('omar'), role: 'member' },
    ...{ workspace: { id: 'workspace-1', name: 'Acme' }, by: 'Dana', expiresAt: 2000 },
    ...{ isUsed: false, isWithdrawn: false, state: 'invited' },
    ...over,
  };
}

/** The SHA-256 of a link's token, as an invitation is kept by. */
export function digestOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** The member of this address as finance, invited unless they are in. */
function invitedBy(email: string, { members }: SeatsKept): WorkspaceMember {
  const isIn = members.some((one) => one.email === email && one.state === 'active');
  if (isIn) throw new Error(`${email} is in already`);
  return workspaceMember({ email, person: null, role: 'finance', state: 'invited' });
}

/** Omar, or whoever is named, invited by Dana as finance with this token, till the second 2,000,000,000. */
export function makeSentInvitation(token: string, { email, name }: Named = makeInvitee()): SentInvitation {
  const judge = (kept: SeatsKept): WorkspaceMember => invitedBy(email, kept);
  const change = { email, by: makeEmail(), note: 'Invited by a link', judge };
  return { digest: digestOf(token), name, byName: 'Dana', expiresAt: 2_000_000_000, change };
}

/** An invitation in memory: as sent, its workspace, and what became of it. */
interface Held {
  readonly workspace: string;
  readonly sent: SentInvitation;
  /** The member as they were invited. */
  readonly member: WorkspaceMember;
  end: 'used' | 'withdrawn' | null;
}

/** The invitations in memory, over the members and who belongs where; each call all at once, as a transaction is. */
export class MemoryInvitations implements InvitationsStore {
  /** Every invitation sent, in order. */
  readonly held: Held[] = [];
  /** What each workspace is called and its icon, by its id: Acme with none where a test says nothing. */
  readonly shown = new Map<string, { readonly name: string; readonly logo: string | null }>();
  /** What happens just before the next write, once: another request that got there first. */
  meanwhile: (() => Promise<void>) | null = null;
  readonly #members: MemoryMembers;
  readonly #belonging: MemoryBelonging;

  /** Over these members and who belongs where. */
  constructor(members: MemoryMembers, belonging = new MemoryBelonging()) {
    this.#members = members;
    this.#belonging = belonging;
  }

  /** The member and the invitation kept, unless its judgement refuses; the one open before withdrawn. */
  async send(workspace: string, sent: SentInvitation): Promise<WorkspaceMember> {
    await this.#interrupted();
    const member = await this.#members.change(workspace, sent.change);
    const open = this.#lastIn(workspace, member.email);
    if (open?.end === null) open.end = 'withdrawn';
    this.held.push({ workspace, sent, member, end: null });
    return member;
  }

  /** The invitation with this digest, its member as kept now. */
  withDigest(digest: string): Promise<KeptInvitation | null> {
    return this.#kept(this.held.find((one) => one.sent.digest === digest));
  }

  /** The last invitation of this workspace to this address, its member as kept now. */
  lastTo(workspace: string, email: string): Promise<KeptInvitation | null> {
    return this.#kept(this.#lastIn(workspace, email));
  }

  /** The invitations to this address open at this second, the last sent first. */
  async openTo(email: string, now: number): Promise<WaitingInvitation[]> {
    const theirs = this.held.filter(({ member, end }) => member.email === email && end === null);
    const kept = await Promise.all(theirs.reverse().map((one) => this.#kept(one)));
    return kept.flatMap((one) =>
      one?.state === 'invited' && one.expiresAt > now
        ? [{ workspace: one.workspace, logo: this.#shownAs(one.workspace.id).logo, by: one.by, email }]
        : [],
    );
  }

  /** Whether one of those is. */
  async hasOpen(email: string, now: number): Promise<boolean> {
    return (await this.openTo(email, now)).length > 0;
  }

  /** The invitation used up and its member in, when it is open. */
  redeem(digest: string, now: number): Promise<boolean> {
    return this.#usedUp(() => this.held.find((one) => one.sent.digest === digest), now);
  }

  /** The last invitation of this workspace to this address used up and its member in, when it is open. */
  redeemOpen(workspace: string, email: string, now: number): Promise<boolean> {
    return this.#usedUp(() => this.#lastIn(workspace, email), now);
  }

  /** What the workspace is called, and its icon. */
  #shownAs(workspace: string): { readonly name: string; readonly logo: string | null } {
    return this.shown.get(workspace) ?? { name: 'Acme', logo: null };
  }

  /** The last invitation sent of this workspace to this address. */
  #lastIn(workspace: string, email: string): Held | undefined {
    return this.held.findLast((one) => one.workspace === workspace && one.member.email === email);
  }

  /** The invitation as kept, its member as kept now; null for none. */
  async #kept(found: Held | undefined): Promise<KeptInvitation | null> {
    if (found === undefined) return null;
    const { workspace, sent, end } = found;
    const { email, role } = found.member;
    const member = await this.#member(workspace, email);
    const kept = member?.role ?? role;
    return {
      ...{ workspace: { id: workspace, name: this.#shownAs(workspace).name }, email, name: sent.name, by: sent.byName },
      ...{
        role: roleInvited(kept, this.#members.held.find(({ id }) => id === kept)?.name ?? null),
        state: member?.state ?? 'left',
        expiresAt: sent.expiresAt,
      },
      ...{ isUsed: end === 'used', isWithdrawn: end === 'withdrawn' },
    };
  }

  /** The invitation found once what happens in between has happened, used up and its member in, when it is open. */
  async #usedUp(find: () => Held | undefined, now: number): Promise<boolean> {
    await this.#interrupted();
    const found = find();
    if (found === undefined) return false;
    const { workspace, sent } = found;
    const member = await this.#member(workspace, found.member.email);
    if (found.end !== null || sent.expiresAt <= now || member?.state !== 'invited') return false;
    found.end = 'used';
    const { email } = member;
    await this.#members.keep(workspace, { member: { ...member, state: 'active' }, by: email, note: 'Joined' });
    this.#belonging.theirs.set(email, [...(this.#belonging.theirs.get(email) ?? []), workspace]);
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
