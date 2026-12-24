// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The list of a person's workspaces, to pick one after signing in (`/?pick=workspace`, #388): the design system's
 * SignIn given the workspaces.
 *
 * @remarks
 * The start shows it too, when several workspaces are the person's and none is open (`mustPick`): the server leaves
 * them all closed at a sign-in that ends there. A pick opens the workspace at the server, then its address.
 */
import type { SignInProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { OwnSession } from '../application/session.ts';
import { mustSayWho } from '../application/who.ts';
import { pickWorkspace, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';
import { workspaceOf } from './signedIn.ts';
import { drawingSignIn, START, startOf, takeRefusal } from './signIn.ts';
import { mountSignInHere } from './signInHere.ts';
import { againOf } from './switcher.ts';
import { stepsAddress } from './workspaceSteps.ts';

/** The address of the list. */
export const PICK_PAGE = '/?pick=workspace';

/** The window the list mounts into, and the first visit's screen after it. */
type PickHost = Parameters<typeof mountSignInHere>[0];

/** What the list needs: whose it is, their workspaces, the server that opens one, entering under another name. */
interface PickDeps {
  readonly session: OwnSession;
  /** Null when they could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  readonly source: Pick<WorkspaceSource, 'open'>;
  readonly reporter: ErrorReporter;
  /** Enter under this name: null once entered, else the reason. */
  readonly enter: (name: string) => Promise<string | null>;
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
  const nobody = { ...session, person: null };
  if (!mustSayWho(nobody)) {
    go(startOf('google'));
    return;
  }
  window.history.replaceState(null, '', START);
  mountSignInHere(window, nobody, { enter, page: START });
}

/** SignIn's props for the list: the workspaces, whose they are, a pick at the server, the steps, another account. */
function listProps(
  window: PickHost,
  { deps, rows, go }: { deps: PickDeps; rows: readonly WorkspaceRow[]; go: Go },
): SignInProps {
  const { ways, person } = deps.session;
  const onOther = (): void => {
    askAnother(window, deps, go);
  };
  const start = (way: string): void => {
    go(startOf(way));
  };
  const signInAgain = againOf({ ways, start }) ?? onOther;
  const ranOut = new Set(rows.filter((row) => row.expired).map((row) => row.id));
  return {
    workspaces: rows.map(workspaceOf),
    account: { name: person.name, ...(person.email === null ? {} : { email: person.email }) },
    onPick: (id) => {
      if (!ranOut.has(id)) return pickWorkspace({ ...deps, go }, id);
      signInAgain(id);
      return undefined;
    },
    onNew: () => {
      go(stepsAddress(''));
    },
    onOther,
  };
}

/**
 * Whether the only workspace there is opened at once; false when it is not the only one, ran out or was refused.
 *
 * @remarks
 * The refusal is reported by the pick itself; the list then drawn is where the person tries again.
 */
async function hasOpenedOnly(deps: PickDeps, rows: readonly WorkspaceRow[], go: Go): Promise<boolean> {
  const [only, ...others] = rows;
  if (only === undefined || only.expired || others.length > 0) return false;
  const [opened] = await Promise.allSettled([pickWorkspace({ ...deps, go }, only.id)]);
  return opened.status === 'fulfilled';
}

/**
 * Mount the list into `#root`, in the viewer's language and theme; the only workspace there is opens with no list.
 *
 * @remarks
 * Workspaces that could not be read leave the start to say what is wrong, in the plan's own request. The reason a
 * sign-in with another account was refused leaves the address, so it is not said later over something else.
 *
 * @knownIssue design - the list has no place to say why signing in with another account came to nothing (#469)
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
  if (await hasOpenedOnly(deps, rows, go)) return;
  takeRefusal(window);
  drawingSignIn(window)(listProps(window, { deps, rows, go }));
}
