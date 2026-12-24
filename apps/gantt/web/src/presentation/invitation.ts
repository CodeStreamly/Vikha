// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page an invitation's link opens (`/invite`): the design system's SignIn with what the link opens, whose sign-in
 * lets the person in; for one signed in with the invited address already, the workspace to pick, which joins at once.
 *
 * @remarks
 * A refusal shows as the server said it. Once the link is over, signing in leads into the copy itself, not back here.
 *
 * @security an invitation's token, in the address's fragment - it leaves the address, and so the browser's history,
 * before anything is asked
 */
import type { SignInProps, Workspace } from '../../../design-system/index.d.ts';
import {
  joinWith,
  openInvitation,
  type InvitationPorts,
  type InvitationShown,
  type OpenInvitation,
} from '../application/invitation.ts';
import type { PageSession } from '../application/session.ts';
import { FIRST_VISIT } from './firstVisit.ts';
import { drawingSignIn, START, startOf, waysOf, type Address, type SignInHost } from './signIn.ts';

/** The invitation's page, as the server serves it and a sign-in ends on it. */
export const INVITE_PAGE = '/invite';

/** The part of the window the page mounts into and reads: `#root`, the viewer's look, SignIn, the address, its changes. */
type InvitationHost = SignInHost &
  Address & {
    readonly location: { readonly hash: string; reload(): void };
    addEventListener(type: 'hashchange', listener: () => void): void;
  };

/** The link's token and the reason a sign-in came back with, both taken out of the address; null for each not there. */
function takeArrival({ location, history }: InvitationHost): Parameters<typeof openInvitation>[1] {
  const [token, refusal] = [location.hash.slice(1), new URLSearchParams(location.search).get('signIn')];
  history.replaceState(null, '', INVITE_PAGE);
  return { token: token === '' ? null : token, refusal };
}

/**
 * The invited workspace as SignIn's only row, under «Invited to».
 *
 * @knownIssue design - joining when signed in already is SignIn's workspace list under its own words («Which workspace
 * to open»), with nobody named as inviting and no way to sign in with another account (#461)
 */
function joinProps({ workspace, email, role }: OpenInvitation, join: () => void): SignInProps {
  const row: Workspace = { id: 'invited', name: workspace, logo: null, email, role };
  return { workspaces: [row], onPick: join };
}

/** The invitation as SignIn shows it; the server knows the workspace by its name alone. */
function inviteOf({ workspace, email, role, by }: OpenInvitation): NonNullable<SignInProps['invite']> {
  return { workspace: { name: workspace, logo: null, accent: null }, role, by, email };
}

/**
 * Mount the page into `#root`, and show what the link opens once the server said it.
 *
 * @remarks
 * Another link opened over the page changes only the fragment, so the page loads again to read it.
 */
export async function mountInvitation(
  window: InvitationHost,
  session: PageSession,
  ports: InvitationPorts,
): Promise<void> {
  const draw = drawingSignIn(window);
  window.addEventListener('hashchange', () => {
    window.location.reload();
  });
  const drawSignIn = ({ invitation, refusal }: InvitationShown): void => {
    const start = (way: string): void => {
      window.location.assign(startOf(way, invitation === null ? START : INVITE_PAGE));
    };
    const invite = invitation === null ? null : inviteOf(invitation);
    draw({ invite, ways: waysOf(session.ways, { start, enter: null }), error: refusal });
  };
  const shown = await openInvitation(ports, takeArrival(window), session.person);
  const { invitation, canJoin } = shown;
  if (invitation === null || !canJoin) {
    drawSignIn(shown);
    return;
  }
  let isJoining = false;
  const join = async (): Promise<void> => {
    if (isJoining) return;
    isJoining = true;
    const refused = await joinWith(ports, invitation);
    if (refused === null) window.location.assign(FIRST_VISIT);
    else drawSignIn(refused);
  };
  draw(joinProps(invitation, () => void join()));
}
