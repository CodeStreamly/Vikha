// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Inviting a person by a link: the server's invitations, and GanttApp's «Invite»; what the link's page shows whoever
 * opens it is `invited.ts`.
 *
 * @security the token of an invitation - it is handed to the server once and kept nowhere on the page, in no report
 * either
 */
import type { IsoDate, MemberRights } from '@vikha/domain';
import type { GanttAppProps, WorkspaceMember as ListedMember } from '../../../design-system/index.d.ts';
import { shownAs } from './members.ts';
import type { ErrorReporter } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import { accessKept, type RolesReading } from './rolesKept.ts';
import type { TeamMember } from './teamPorts.ts';

/**
 * Whom an invitation is for: their name, the address they are to sign in with, and the access they are given; null for
 * one sent a link again, who keeps the access they have.
 */
interface Invitee {
  readonly name: string;
  readonly email: string;
  readonly given: Pick<MemberRights, 'role' | 'access'> | null;
}

/** A person invited: the member the server keeps, and the link, shown this once, with the last day it works. */
export interface Invited {
  readonly member: TeamMember;
  readonly link: string;
  readonly until: IsoDate;
}

/** What an open invitation says: the workspace's name, the invited address, the role, and who invites. */
export interface OpenInvitation {
  readonly workspace: string;
  readonly email: string;
  /** A ready role's id, or the name of one of the workspace's own. */
  readonly role: string;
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

/** The server refused: its sentence is for the person, `why` its word for what is wrong with the link; null for none. */
export class InvitationRefusedError extends Error {
  override readonly name = 'InvitationRefusedError';
  readonly why: string | null;

  constructor(message: string, why: string | null) {
    super(message);
    this.why = why;
  }
}

/** The server's invitations, and where a failure that is no refusal goes. */
export interface InvitationPorts {
  readonly server: InvitationServer;
  readonly reporter: ErrorReporter;
}

/** The ports with GanttApp's reading of a member by roles, which its form says an access in. */
interface InvitingPorts extends InvitationPorts {
  readonly roles: RolesReading;
}

/** «Invite» and «Send again» as GanttApp takes them. */
type Inviting = Required<Pick<GanttAppProps, 'onInvite' | 'onInviteAgain'>>;

/**
 * GanttApp's «Invite» and «Send again»: each person invited `today`, with their link and its last day.
 *
 * @remarks
 * The server takes one person at a time, so the addresses go one after another, and the first refused stops the rest and
 * rejects with the server's reason. Those invited before it stay so; inviting them again only makes a new link. The form
 * asks for no name, so the address stands for it. The server sends no mail: the links are the person's to send. An
 * access the server has no way to keep is refused before anybody is invited (`rolesKept.ts`); whoever is sent a link
 * again keeps the access they have.
 */
export function inviting({ server, reporter, roles }: InvitingPorts, today: IsoDate): Inviting {
  const expected = { kind: InvitationRefusedError, action: 'invite a person' };
  const invite = async (invitee: Invitee, by: string | null): Promise<ListedMember> => {
    const { member, until, link } = await reportedUnless(reporter, expected, () => server.invite(invitee));
    return { ...shownAs({ member: member.person, email: member.email }, member), by, invited: today, until, link };
  };
  return {
    onInvite: async ({ emails, ...chosen }, { by }) => {
      const given = accessKept(chosen, null, roles);
      return emails.reduce<Promise<ListedMember[]>>(
        async (before, email) => [...(await before), await invite({ name: email, email, given }, by)],
        Promise.resolve([]),
      );
    },
    onInviteAgain: ({ email }, { by }) =>
      email === undefined
        ? Promise.reject(new Error('They have no e-mail to be invited by'))
        : invite({ name: email, email, given: null }, by),
  };
}
