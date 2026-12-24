// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for whoever is signed in, as the design system's SignIn lists them beside their workspaces
 * (#388): each with who invited and the address it is for, accepted there.
 */
import type { SignInProps, WorkspaceInvitation } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import {
  acceptInvitation,
  type WaitingInvitation,
  type WaitingInvitationSource,
} from '../application/waitingInvitations.ts';
import { FIRST_VISIT } from './firstVisit.ts';

/** What the invitations need: those that wait, the server that accepts one, where a failure goes, going to a page. */
interface WaitingDeps {
  readonly invitations: readonly WaitingInvitation[];
  readonly invited: Pick<WaitingInvitationSource, 'accept'>;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
}

/** The id the list knows an invitation by: two accounts of one browser may be invited into the same workspace. */
function idOf({ workspace, email }: WaitingInvitation): string {
  return `${workspace.id} ${email}`;
}

/** The invitation as SignIn lists it: no icon where the workspace has none. */
function listedOf(invitation: WaitingInvitation): WorkspaceInvitation {
  const { workspace, logo, by, email } = invitation;
  return { id: idOf(invitation), name: workspace.name, ...(logo === null ? {} : { logo }), by, email };
}

/** SignIn's props for the invitations: one accepted lets its account in, then opens their first visit there. */
export function waitingProps(deps: WaitingDeps): Required<Pick<SignInProps, 'invitations' | 'onAccept'>> {
  const { invitations, invited, reporter, go } = deps;
  return {
    invitations: invitations.map(listedOf),
    onAccept: (id) => {
      const accepted = invitations.find((one) => idOf(one) === id);
      return accepted && acceptInvitation({ source: invited, reporter, page: FIRST_VISIT, go }, accepted);
    },
  };
}
