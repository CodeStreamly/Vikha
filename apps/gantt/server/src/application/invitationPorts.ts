// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What inviting a person needs from outside: where invitations are kept; `ports.ts` hands it on. */
import type { KeptInvitation, WaitingInvitation } from '../domain/invitation.ts';
import type { MemberChange } from './workspacePorts.ts';

/** An invitation as it is sent: its token's digest, whom it is for, who sent it, when it runs out. */
export interface SentInvitation {
  readonly digest: string;
  /** The name typed for the invited person. */
  readonly name: string;
  /** The name of the person who sent it. */
  readonly byName: string;
  /** The second it runs out at. */
  readonly expiresAt: number;
  /** The invited member as kept, with who invited them and why. */
  readonly change: MemberChange;
}

/**
 * The invitations into the copy's workspaces.
 *
 * @security every invitation's token - kept only as its digest, so what is kept opens no workspace
 */
export interface InvitationsStore {
  /**
   * Keep the invited member and the invitation at once, one still open for the same address withdrawn: false, and
   * nothing kept, when the person is in the workspace by now.
   */
  send(workspace: string, invitation: SentInvitation): Promise<boolean>;
  /** The invitation with this digest, in whichever workspace; null when none is kept. */
  withDigest(digest: string): Promise<KeptInvitation | null>;
  /**
   * Use up the invitation and let its member in, both at once: false, and nothing changed, when it is not open at
   * this second.
   *
   * @remarks
   * Of two calls at once, one lets the member in.
   */
  redeem(digest: string, now: number): Promise<boolean>;
  /**
   * The invitations to this address (in lower case) open at this second, of whichever workspaces, the last sent first.
   */
  openTo(email: string, now: number): Promise<WaitingInvitation[]>;
  /** The last invitation of this workspace to this address (in lower case), open or not; null when none is kept. */
  lastTo(workspace: string, email: string): Promise<KeptInvitation | null>;
  /** As {@link redeem}, for the invitation of this workspace to this address (in lower case) that is open. */
  redeemOpen(workspace: string, email: string, now: number): Promise<boolean>;
}
