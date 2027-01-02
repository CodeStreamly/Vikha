// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Inviting a person into the workspace, and joining it by the invitation's link or by the invited address: only that
 * address, once, in time.
 *
 * @remarks
 * Sending is the held workspace's; opening and joining are the copy's, since a link names its workspace itself and an
 * address may be invited into several (#388). The rules are `domain/invitation.ts`.
 *
 * @security joining a workspace - the token is made here, handed out once in the link and kept only as its digest; an
 * address joins without it only when its account proves the address, which the caller has checked
 */
import type { WorkspaceMember } from '@vikha/domain';
import {
  INVITED_FOR,
  invitedMember,
  InvitationRefused,
  openInvitation,
  type Invitation,
  type Invitee,
  type WaitingInvitation,
} from '../domain/invitation.ts';
import { calledBy } from '../domain/newcomers.ts';
import { RefusedError } from '../domain/recording.ts';
import type { InvitationsStore, Moment, SeatsKept, Secrets } from './ports.ts';
import type { Entrance, NotSignedIn, SignedIn } from './signInPorts.ts';
import type { TeamAccess } from './teamAccess.ts';

/** What inviting works over. */
interface InvitationParts {
  readonly team: Pick<TeamAccess, 'held' | 'space'>;
  readonly store: InvitationsStore;
  readonly secrets: Pick<Secrets, 'secret' | 'digest'>;
  readonly moment: Moment;
}

/**
 * An invitation just sent: the member as kept, their workspace's address, the token of the link, the second it runs out
 * at.
 */
interface Sent {
  readonly member: WorkspaceMember;
  readonly address: string;
  readonly token: string;
  readonly expiresAt: number;
}

/** The way into the copy an open invitation is, and the id of the workspace it leads to. */
interface InvitedIn extends Entrance {
  readonly ok: true;
  readonly workspace: string;
}

/** What the invitation answers somebody who signs in, or why it does not let them in. */
async function toldBy<T>(asked: Promise<T>): Promise<T | NotSignedIn> {
  try {
    return await asked;
  } catch (error: unknown) {
    if (error instanceof InvitationRefused) return { ok: false, reason: error.message, invitation: error.why };
    throw error;
  }
}

/** Why the invitation does not let this account in, naming it when it is for another; null when it does. */
async function refusalOf(account: string, asked: Promise<Invitation>): Promise<NotSignedIn | null> {
  const told = await toldBy(asked.then(() => null));
  return told?.invitation === 'otherAddress' ? { ...told, account } : told;
}

/** The invitations of the held workspace, and the links of the whole copy. */
export class InvitationService {
  readonly #parts: InvitationParts;

  /** Over the held workspace's team, the store, the secrets and the clock. */
  constructor(parts: InvitationParts) {
    this.#parts = parts;
  }

  /**
   * Invite the person as the asker, by their email and name; an earlier link of theirs stops working.
   *
   * @throws NotAllowedError when the asker may not give that access; RefusedError when the person is in already or the
   * copy holds no workspace.
   */
  async invite(asker: Pick<SignedIn, 'email' | 'name'>, invitee: Invitee): Promise<Sent> {
    const { team, store, secrets, moment } = this.#parts;
    const held = await team.held();
    if (held === null) throw new RefusedError('The copy holds no workspace');
    const space = await team.space();
    const judge = ({ members, roles, hasComeIn }: SeatsKept): WorkspaceMember => {
      const judging = { roster: { ...held.roster, kept: members }, space: { ...space, roles }, hasComeIn };
      return invitedMember(judging, asker.email, invitee);
    };
    const [token, expiresAt] = [secrets.secret(), moment.seconds() + INVITED_FOR];
    const seat = { email: invitee.email.toLowerCase(), by: asker.email.toLowerCase() };
    const change = { ...seat, note: 'Invited by a link', judge };
    const digest = secrets.digest(token);
    const sent = { digest, name: invitee.name, byName: calledBy(asker), expiresAt, change };
    const member = await store.send(held.id, sent);
    return { member, address: held.address, token, expiresAt };
  }

  /**
   * The invitation this token opens; opening uses nothing up.
   *
   * @throws InvitationRefused when it lets nobody in.
   */
  async open(token: string): Promise<Invitation> {
    const { store, secrets, moment } = this.#parts;
    return openInvitation(await store.withDigest(secrets.digest(token)), moment.seconds());
  }

  /**
   * Let the person with this proven address into the invitation's workspace, using the invitation up.
   *
   * @throws InvitationRefused when it lets nobody in, or not this address; nothing is used up then.
   */
  async join(token: string, email: string): Promise<Invitation> {
    const invitation = await this.#openFor(token, email);
    const { store, secrets, moment } = this.#parts;
    if (await store.redeem(secrets.digest(token), moment.seconds())) return invitation;
    await this.open(token);
    throw new InvitationRefused('used');
  }

  /** The invitations that wait for this proven address, any case, in whichever of the copy's workspaces. */
  openTo(email: string): Promise<WaitingInvitation[]> {
    const { store, moment } = this.#parts;
    return store.openTo(email.toLowerCase(), moment.seconds());
  }

  /** Whether an invitation waits for this proven address. */
  hasOpen(email: string): Promise<boolean> {
    const { store, moment } = this.#parts;
    return store.hasOpen(email.toLowerCase(), moment.seconds());
  }

  /**
   * Let the person with this proven address into the workspace that invited it, using the invitation up.
   *
   * @throws InvitationRefused when no invitation of the workspace to the address is open; nothing is used up then.
   */
  async joinOpen(workspace: string, email: string): Promise<Invitation> {
    const [{ store, moment }, address] = [this.#parts, email.toLowerCase()];
    const opened = async (): Promise<Invitation> =>
      openInvitation(await store.lastTo(workspace, address), moment.seconds());
    const invitation = await opened();
    if (await store.redeemOpen(workspace, address, moment.seconds())) return invitation;
    await opened();
    throw new InvitationRefused('used');
  }

  /**
   * The way into the copy this invitation is, for somebody signing in, or why it is none: they are asked for the
   * invited address first, and the invitation is used up once they have a session.
   */
  entrance(token: string): Promise<InvitedIn | NotSignedIn> {
    return toldBy(
      this.open(token).then(({ workspace }) => ({
        ok: true,
        workspace: workspace.id,
        admits: ({ email }) => refusalOf(email, this.#openFor(token, email)),
        enters: ({ email }) => refusalOf(email, this.join(token, email)),
      })),
    );
  }

  /** The open invitation, when it is for this address, any case. */
  async #openFor(token: string, email: string): Promise<Invitation> {
    const invitation = await this.open(token);
    if (invitation.email !== email.toLowerCase()) throw new InvitationRefused('otherAddress');
    return invitation;
  }
}
