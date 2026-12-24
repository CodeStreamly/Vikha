// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for the accounts a browser is signed in with (#388): read for the list of workspaces, and
 * accepted there, without the invitation's link.
 *
 * @remarks
 * Whom an invitation waits for is the server's to say: it lists only those sent to an address the browser's accounts
 * prove. One opened by its link is `invitation.ts` and `invited.ts`.
 */
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';
import { reported } from './reporting.ts';

/** An invitation not accepted yet: the workspace, its icon (null: none), who invited and the address it is for. */
export interface WaitingInvitation {
  readonly workspace: { readonly id: string; readonly name: string };
  readonly logo: string | null;
  readonly by: string;
  readonly email: string;
}

/** The server's waiting invitations (`GET /api/invitations`, `POST /api/invitations/accept-open`). */
export interface WaitingInvitationSource {
  /**
   * Those of every account the browser is signed in with; rejects when the server refuses or answers something else.
   */
  list(): Promise<readonly WaitingInvitation[]>;
  /**
   * Join by this one and open its workspace: the address it opens at, null when it has none; rejects with the server's
   * reason when it lets nobody in.
   */
  accept(invitation: Pick<WaitingInvitation, 'workspace' | 'email'>): Promise<string | null>;
}

/** What an accept needs: the server, where a failure goes, the page whoever joined arrives at, and going there. */
interface Accepting {
  readonly source: Pick<WaitingInvitationSource, 'accept'>;
  readonly reporter: ErrorReporter;
  /** The page's address within the workspace's own, `/` first. */
  readonly page: string;
  readonly go: (url: string) => void;
}

/** The invitations that wait; none once a failure to read them is reported, so the list goes on without them. */
export async function readInvitations(
  source: Pick<WaitingInvitationSource, 'list'>,
  reporter: ErrorReporter,
): Promise<readonly WaitingInvitation[]> {
  return (await orReported(() => source.list(), reporter, { action: 'read the invitations' })) ?? [];
}

/**
 * Join by the invitation, then go to the page whoever joined arrives at, at the workspace's own address when it has
 * one.
 *
 * @remarks
 * Rejects with the server's reason when it lets nobody in, which the list says; it is reported too.
 */
export async function acceptInvitation(at: Accepting, invitation: WaitingInvitation): Promise<void> {
  const url = await reported(at.reporter, 'accept an invitation', () => at.source.accept(invitation));
  at.go(url === null ? at.page : new URL(at.page, url).href);
}
