// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Inviting a person by a link, and what the link's page shows whoever opens it: what it opens, joining, or why not.
 *
 * @remarks
 * A person joins by signing in from the page, which the server finishes, or at once when they are signed in with the
 * invited address already. Whether they may is the server's to say; the page only offers what can work.
 *
 * @security the token of an invitation - it is handed to the server once and kept nowhere on the page, in no report
 * either
 */
import type { AccessRole, IsoDate, WorkspaceMember } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import type { SignedInPerson } from './session.ts';

/** Whom an invitation is for: their name, the address they are to sign in with, and their role. */
interface Invitee {
  readonly name: string;
  readonly email: string;
  readonly role: AccessRole;
}

/** A person invited: the member the server keeps, and the link, shown this once. */
export interface Invited {
  readonly member: WorkspaceMember;
  readonly link: string;
}

/** What an open invitation says: the workspace's name, the invited address, the role, and who invites. */
export interface OpenInvitation {
  readonly workspace: string;
  readonly email: string;
  readonly role: AccessRole;
  readonly by: string;
}

/** The server's invitations; each call rejects with an {@link InvitationRefusedError} when the server refuses it. */
export interface InvitationServer {
  /** Invite this person; resolves with the member kept and the link. */
  invite(person: Invitee): Promise<Invited>;
  /** What the link with this token opens, kept in the browser from then on; null reads the one kept. */
  read(token: string | null): Promise<OpenInvitation>;
  /** Join, as the person signed in, with the invitation the browser keeps; its workspace is open then. */
  accept(): Promise<void>;
}

/** The server refused: its sentence is for the person; `isOver` when the link lets nobody in any more. */
export class InvitationRefusedError extends Error {
  override readonly name = 'InvitationRefusedError';
  readonly isOver: boolean;

  constructor(message: string, isOver: boolean) {
    super(message);
    this.isOver = isOver;
  }
}

/** The server's invitations, and where a failure that is no refusal goes. */
export interface InvitationPorts {
  readonly server: InvitationServer;
  readonly reporter: ErrorReporter;
}

/** How a person opened the page: the token of the link, and why the sign-in they came back from was refused. */
interface Arrival {
  readonly token: string | null;
  readonly refusal: string | null;
}

/** What the page shows: the invitation while it is open, why it did not let the person in, whether they can join now. */
export interface InvitationShown {
  readonly invitation: OpenInvitation | null;
  readonly refusal: string | null;
  readonly canJoin: boolean;
}

/**
 * GanttApp's «Invite» (`onInvite`): the person invited, listed as off the team and invited `today`, and the link.
 *
 * @remarks
 * Rejects with the reason GanttApp says: the server's, or that both the name and the address are needed.
 *
 * @knownIssue design - «Invite» marks the name and the e-mail optional and says the e-mail may be skipped, while an
 * invitation is only for the address it names; the page refuses one without them (#461)
 */
export function inviting(
  { server, reporter }: InvitationPorts,
  today: IsoDate,
): NonNullable<GanttAppProps['onInvite']> {
  return async ({ name, email, role }) => {
    if (name === '' || email === '')
      throw new Error('Type the person’s name and e-mail: the link works only for that address');
    const expected = { kind: InvitationRefusedError, action: 'invite a person' };
    const { member, link } = await reportedUnless(reporter, expected, () => server.invite({ name, email, role }));
    const listed = { person: null, email: member.email, role: member.role, state: member.state, invited: today };
    return { member: listed, person: null, link };
  };
}

/** What a failed call shows: the server's refusal as it said it; any other failure, once reported, in these words. */
function refusalBy(
  error: unknown,
  { reporter, action, told }: { readonly reporter: ErrorReporter; readonly action: string; readonly told: string },
): { readonly refusal: string; readonly isOver: boolean } {
  if (error instanceof InvitationRefusedError) return { refusal: error.message, isOver: error.isOver };
  reporter.report(error, { action });
  return { refusal: told, isOver: false };
}

/** Whether the person is signed in with this address, in any case; one entered by a typed name has none. */
function isAddressOf(person: SignedInPerson | null, email: string): boolean {
  return person?.email?.toLowerCase() === email.toLowerCase();
}

/**
 * What the page shows whoever opens it: the invitation, joined at once only by the person signed in with its address.
 *
 * @remarks
 * The reason a sign-in came back refused with stands over what the link says now: the server keeps no link that is
 * over, so reading it then only says that it is unknown.
 */
export async function openInvitation(
  { server, reporter }: InvitationPorts,
  { token, refusal }: Arrival,
  person: SignedInPerson | null,
): Promise<InvitationShown> {
  try {
    const invitation = await server.read(token);
    return { invitation, refusal, canJoin: refusal === null && isAddressOf(person, invitation.email) };
  } catch (error: unknown) {
    const failed = {
      reporter,
      action: 'read the invitation',
      told: 'The invitation did not open; open its link again',
    };
    return { invitation: null, refusal: refusal ?? refusalBy(error, failed).refusal, canJoin: false };
  }
}

/** Join as the person signed in: null once they are in, else what the page shows, the invitation while it is still good. */
export async function joinWith(
  { server, reporter }: InvitationPorts,
  invitation: OpenInvitation,
): Promise<InvitationShown | null> {
  try {
    await server.accept();
    return null;
  } catch (error: unknown) {
    const failed = { reporter, action: 'join by an invitation', told: 'Joining failed; try again' };
    const { refusal, isOver } = refusalBy(error, failed);
    return { invitation: isOver ? null : invitation, refusal, canJoin: false };
  }
}
