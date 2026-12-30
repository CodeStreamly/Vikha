// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The list of a person's workspaces, to pick one after signing in (`/?pick=workspace`, #388), and of the invitations
 * that wait for them: the design system's SignIn given both.
 *
 * @remarks
 * The start shows it too, when none of their workspaces is open and there are several or an invitation waits
 * (`mustPick`): the server leaves them all closed at a sign-in that ends there. A pick opens the workspace at the
 * server, then its address. Somebody in no workspace gets the same list, with their invitations or with nothing.
 */
import type { SignInProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { PageSession, WaitingAccount } from '../application/session.ts';
import { refusedAt, type SignInRefusal } from '../application/signInPage.ts';
import type { WaitingInvitation, WaitingInvitationSource } from '../application/waitingInvitations.ts';
import { mustSayWho, type Enter } from '../application/who.ts';
import { pickWorkspace, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';
import { workspaceOf } from './signedIn.ts';
import { drawingSignIn, START, startOf, takeRefusal } from './signIn.ts';
import { mountSignInHere } from './signInHere.ts';
import { againOf } from './switcher.ts';
import { waitingProps } from './waitingInvitations.ts';
import { stepsAddress } from './workspaceSteps.ts';

/** The window the list mounts into, and the first visit's screen after it. */
type PickHost = Parameters<typeof mountSignInHere>[0];

/** What the list needs: whose it is, what is theirs, the server that opens it, entering under another name. */
interface PickDeps {
  /** Their name, their address (none when entered by name), whether they may make a workspace. */
  readonly whose: WaitingAccount;
  /** The ways into the copy and its names, for another account. */
  readonly session: Pick<PageSession, 'ways' | 'names'>;
  /** Null when they could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  readonly invitations: readonly WaitingInvitation[];
  /** Go to the workspace picked, at the address it opens at; to its start unless given. */
  readonly land?: Go;
  /** Why another account's sign-in came to nothing, when the start took it from the address already. */
  readonly refusal?: SignInRefusal | null;
  readonly source: Pick<WorkspaceSource, 'open'>;
  readonly invited: Pick<WaitingInvitationSource, 'accept'>;
  readonly reporter: ErrorReporter;
  readonly enter: Enter;
}

/** Whether the page's address asks for the list. */
export function isPicking(search: string): boolean {
  return new URLSearchParams(search).get('pick') === 'workspace';
}

/** Go to this page. */
type Go = (url: string) => void;

/**
 * Show the ways into the copy for somebody else: the first visit's screen where a name can be entered, else the
 * account's sign-in at once.
 *
 * @remarks
 * Both end on the start, so the list's own address is left first: a name entered loads the page again where it is.
 */
function askAnother(window: PickHost, { session, enter }: PickDeps, go: Go): void {
  const nobody = { ways: session.ways, names: session.names, person: null };
  if (!mustSayWho(nobody)) {
    go(startOf('google'));
    return;
  }
  window.history.replaceState(null, '', START);
  mountSignInHere(window, nobody, { enter, page: START });
}

/**
 * SignIn's props for the list: the workspaces and invitations, whose they are, a pick at the server, the steps, another
 * account.
 */
function listProps(
  window: PickHost,
  { deps, rows, go }: { deps: PickDeps; rows: readonly WorkspaceRow[]; go: Go },
): SignInProps {
  const { name, email, canAdd } = deps.whose;
  const onOther = (): void => {
    askAnother(window, deps, go);
  };
  const start = (way: string): void => {
    go(startOf(way));
  };
  const signInAgain = againOf({ session: deps.session, start }) ?? onOther;
  const ranOut = new Set(rows.filter((row) => row.expired).map((row) => row.id));
  return {
    workspaces: rows.map(workspaceOf),
    ...waitingProps({ ...deps, go }),
    account: { name, ...(email === null ? {} : { email }) },
    onPick: (id) => {
      if (!ranOut.has(id)) return pickWorkspace({ ...deps, go: deps.land ?? go }, id);
      signInAgain(id);
      return undefined;
    },
    ...(canAdd && {
      onNew: () => {
        go(stepsAddress(''));
      },
    }),
    onOther,
  };
}

/**
 * Whether the only workspace there is opened at once; false when an invitation waits beside it, it is not the only one,
 * ran out or was refused.
 *
 * @remarks
 * The refusal is reported by the pick itself; the list then drawn is where the person tries again.
 */
async function hasOpenedOnly(deps: PickDeps, rows: readonly WorkspaceRow[], go: Go): Promise<boolean> {
  const [only, ...others] = rows;
  const isAlone = others.length + deps.invitations.length === 0;
  if (only === undefined || only.expired || !isAlone) return false;
  const [opened] = await Promise.allSettled([pickWorkspace({ ...deps, go }, only.id)]);
  return opened.status === 'fulfilled';
}

/**
 * Mount the list into `#root`, in the viewer's language and theme; the only workspace there is opens with no list.
 *
 * @remarks
 * Workspaces that could not be read leave the start to say what is wrong, in the plan's own request. The list says why
 * a sign-in with another account was refused; the reason leaves the address, so it is said once, and goes along to the
 * only workspace, which says it over its plan.
 */
export async function mountPick(window: PickHost, deps: PickDeps): Promise<void> {
  const { rows } = deps;
  const go = (url: string): void => {
    window.location.assign(url);
  };
  if (rows === null) {
    go(START);
    return;
  }
  const error = takeRefusal(window) ?? deps.refusal ?? null;
  const goTold: Go = (url) => {
    go(error === null ? url : refusedAt(url, error));
  };
  if (await hasOpenedOnly(deps, rows, goTold)) return;
  drawingSignIn(window)({ ...listProps(window, { deps, rows, go }), error });
}
