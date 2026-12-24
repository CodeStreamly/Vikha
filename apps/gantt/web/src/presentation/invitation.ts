// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page an invitation's link opens (`/invite`): for somebody signed in the design system's InvitePage, which joins,
 * or says why not in their language and leads on; for anybody else its SignIn with the invitation, whose sign-in lets
 * them in.
 *
 * @remarks
 * A name typed on the copy's own machine proves no address, so whoever entered by one signs in with the account too.
 *
 * @security an invitation's token, in the address's fragment - it leaves the address, and so the browser's history,
 * before anything is asked
 */
import type { ReactElement } from 'react';
import type { SignInProps } from '../../../design-system/index.d.ts';
import type { InvitationPorts, OpenInvitation } from '../application/invitation.ts';
import { joinWith, openInvitation, type Account, type Arrival, type InvitationShown } from '../application/invited.ts';
import type { PageSession } from '../application/session.ts';
import { ownIn, readWorkspaces, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';
import { FIRST_VISIT } from './firstVisit.ts';
import { drawSignIn, START, startOf, waysOf, type Address, type SignInHost } from './signIn.ts';
import { inViewersLook, pageRoot, type PageHost } from './viewersLook.ts';

/** The invitation's page, as the server serves it and a sign-in ends on it. */
export const INVITE_PAGE = '/invite';

/** What InvitePage takes. */
export type InvitePageProps = Parameters<Window['Vikha']['InvitePage']>[0];

/** The part of the window the page mounts into and reads: `#root`, the viewer's look, its screens, the address, its changes. */
type InvitationHost = SignInHost &
  PageHost<{ readonly InvitePage: (props: InvitePageProps) => ReactElement }> &
  Address & {
    readonly location: { readonly hash: string; reload(): void };
    addEventListener(type: 'hashchange', listener: () => void): void;
  };

/** What the page needs: the server's invitations, the person's workspaces, and where a failure goes. */
interface InvitationDeps extends InvitationPorts {
  readonly source: Pick<WorkspaceSource, 'list'>;
}

/** What the page draws an invitation with: what it shows, the ways to sign in, and the person's own workspace. */
interface Drawn {
  readonly shown: InvitationShown;
  readonly ways: readonly string[];
  readonly own: WorkspaceRow | null;
}

/** The link's token and the refused sign-in's words, both taken out of the address. */
function takeArrival({ location, history }: InvitationHost): Arrival {
  const [token, query] = [location.hash.slice(1), new URLSearchParams(location.search)];
  history.replaceState(null, '', INVITE_PAGE);
  const told = query.get('signIn');
  const refused = told === null ? null : { told, why: query.get('reason'), account: query.get('account') };
  return { token: token === '' ? null : token, refused };
}

/** The account the person is signed in with, in the workspace at the address or not in it; null for none, or a name. */
function accountOf({ person, outsider }: PageSession): Account | null {
  if (person !== null) return person.email === null ? null : { name: person.name, email: person.email };
  const email = outsider?.email ?? null;
  return email === null ? null : { name: null, email };
}

/** The person's own workspace, to go back to; null with nobody signed in, or none of theirs known. */
async function ownOf({ person, outsider }: PageSession, deps: InvitationDeps): Promise<WorkspaceRow | null> {
  if (person === null && outsider === undefined) return null;
  return ownIn(await readWorkspaces(deps.source, deps.reporter));
}

/** What both screens say of the invitation; the server knows its workspace by the name alone. */
function inviteOf({ workspace, role, by }: OpenInvitation): Pick<NonNullable<SignInProps['invite']>, 'role' | 'by'> & {
  readonly workspace: { readonly name: string; readonly logo: null; readonly accent: null };
} {
  return { workspace: { name: workspace, logo: null, accent: null }, role, by };
}

/**
 * What InvitePage says: the invitation to join, or why it does not let the person in.
 *
 * @knownIssue design - why a sign-in with another account came to nothing is not shown: InvitePage says `message` only
 * for a refusal it has no words for (#466)
 */
function saidOf(
  shown: Exclude<InvitationShown, { kind: 'signIn' }>,
): Omit<InvitePageProps, 'onJoin' | 'onOther' | 'onHome'> {
  const said = { account: shown.account, message: shown.told };
  return shown.kind === 'join' ? { ...said, invite: inviteOf(shown.invitation) } : { ...said, problem: shown.why };
}

/** Draws what the link shows into the page's `#root`; joining goes on to the first visit, or draws why not. */
function drawing(window: InvitationHost, deps: InvitationDeps): (drawn: Drawn) => void {
  const root = pageRoot(window);
  const go = (url: string): void => {
    window.location.assign(url);
  };
  const start = (way: string): void => {
    go(startOf(way, INVITE_PAGE));
  };
  const draw = ({ shown, ways, own }: Drawn): void => {
    if (shown.kind === 'signIn') {
      const invite = { ...inviteOf(shown.invitation), email: shown.invitation.email };
      drawSignIn(window, root, { invite, ways: waysOf(ways, { start, enter: null }), error: shown.told });
      return;
    }
    const props: InvitePageProps = {
      ...saidOf(shown),
      home: own,
      onJoin: async () => {
        const refused = shown.kind === 'join' ? await joinWith(deps, shown.account) : shown;
        if (refused === null) go(FIRST_VISIT);
        else draw({ shown: refused, ways, own });
      },
      onOther: () => {
        start('google');
      },
      onHome: () => {
        go(own?.url ?? START);
      },
    };
    root.render(inViewersLook(window, () => window.React.createElement(window.Vikha.InvitePage, props)));
  };
  return draw;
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
  deps: InvitationDeps,
): Promise<void> {
  const draw = drawing(window, deps);
  window.addEventListener('hashchange', () => {
    window.location.reload();
  });
  const opened = openInvitation(deps, takeArrival(window), accountOf(session));
  const [shown, own] = await Promise.all([opened, ownOf(session, deps)]);
  draw({ shown, ways: session.ways, own });
}
