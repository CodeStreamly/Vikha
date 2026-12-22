// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine: the person picks their name among the names the copy keeps, or types another,
 * or signs in with Google when the copy offers it, then the page opens on the chart.
 *
 * @remarks
 * The screen is the design system's SignIn in the viewer's language and theme, with its language switch
 * (`viewersLook.ts`): the copy's names as its list, else the `name` way, and the `google` way beside it when offered.
 * SignIn keeps the name typed, the busy state and the refusal itself. The reason a sign-in with Google came back with is
 * shown once and taken out of the address (`signIn.ts`).
 */
import type { ReactElement } from 'react';
import type { SignInProps, Workspace } from '../../../design-system/index.d.ts';
import { takeRefusal, waysOf, type Address } from './signIn.ts';
import { renderWithLanguage, type PageHost } from './viewersLook.ts';

/** The part of the window the first visit mounts into: `#root`, the viewer's look, React, SignIn and the address. */
type WhoHost = PageHost<{ readonly SignIn: (props: SignInProps) => ReactElement }> & Address;

/** What the first visit needs: how to enter (null once entered, else the reason), what follows, the ways to sign in. */
interface WhoDeps {
  readonly enter: (name: string) => Promise<string | null>;
  readonly entered: () => void;
  /** The ways of signing in the copy offers besides the name. */
  readonly ways: readonly string[];
  /** The names entered in this copy so far, the first entered first. */
  readonly names: readonly string[];
  /** Start signing in this way. */
  readonly start: (way: string) => void;
}

/**
 * Enter under this name and go on.
 *
 * @throws Error with the server's reason when the entry is refused, which SignIn shows under the name.
 */
async function enterOrRefuse(deps: WhoDeps, name: string): Promise<void> {
  const reason = await deps.enter(name);
  if (reason !== null) throw new Error(reason);
  deps.entered();
}

/** Where the screen is drawn: SignIn drawn into the root, in the viewer's look, with its language switch. */
type Draw = (props: SignInProps) => void;

/** The field to type a name in, with Google beside it when offered, under the reason the last entry or sign-in failed if any. */
function drawField(draw: Draw, deps: WhoDeps, error: string | null = null): void {
  const ways = waysOf(deps.ways, { start: deps.start, enter: (name) => enterOrRefuse(deps, name) });
  draw(error === null ? { ways } : { ways, error });
}

/** A name of the copy as SignIn lists it: a workspace of its own, which the name owns. */
const nameRow = (name: string): Workspace => ({ id: name, name, logo: null, email: name, role: 'owner' });

/**
 * The copy's names as SignIn's list: one picked enters under it (a refusal shows the field with its reason), and
 * «Another name» shows the field.
 *
 * @knownIssue design - with no screen drawn for it, the names are SignIn's workspace list under its own words («Which
 * workspace to open», «Yours», «New workspace» standing for «Another name»), and Google shows only after «New
 * workspace» (#379)
 */
function drawNames(draw: Draw, deps: WhoDeps): void {
  const onPick = (name: string): void => {
    void deps.enter(name).then((reason) => {
      if (reason === null) deps.entered();
      else drawField(draw, deps, reason);
    });
  };
  draw({
    workspaces: deps.names.map(nameRow),
    onPick,
    onNew: () => {
      drawField(draw, deps);
    },
  });
}

/**
 * Mount the first visit into `#root`: the copy's names when it keeps any, else the field for the first.
 *
 * @remarks
 * After a sign-in that came back refused it is the field in either case, since SignIn shows no reason over its list.
 */
export function mountWho(window: WhoHost, deps: WhoDeps): void {
  const host = window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const root = window.ReactDOM.createRoot(host);
  const draw: Draw = (props) => {
    renderWithLanguage(window, root, (choice) =>
      window.React.createElement(window.Vikha.SignIn, { ...props, ...choice }),
    );
  };
  const refusal = takeRefusal(window);
  if (refusal !== null || deps.names.length === 0) drawField(draw, deps, refusal);
  else drawNames(draw, deps);
}
