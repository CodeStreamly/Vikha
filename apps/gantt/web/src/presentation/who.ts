// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit to a copy on its own machine: its one person types a name and is in, or signs in with Google when
 * the copy offers it, then the page opens on the chart.
 *
 * @remarks
 * The screen is the design system's SignIn with the `name` way, and the `google` way beside it when offered, in the
 * viewer's language and theme, with its language switch (`viewersLook.ts`). SignIn keeps the name typed, the busy state and the refusal itself.
 */
import type { ReactElement } from 'react';
import type { SignInProps } from '../../../design-system/index.d.ts';
import { waysOf } from './signIn.ts';
import { renderWithLanguage, type PageHost } from './viewersLook.ts';

/** The part of the window the first visit mounts into: `#root`, the viewer's look, React and SignIn. */
type WhoHost = PageHost<{ readonly SignIn: (props: SignInProps) => ReactElement }>;

/** What the first visit needs: how to enter (null once entered, else the reason), what follows, the ways to sign in. */
interface WhoDeps {
  readonly enter: (name: string) => Promise<string | null>;
  readonly entered: () => void;
  /** The ways of signing in the copy offers besides the name. */
  readonly ways: readonly string[];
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

/** Mount the first visit into `#root`. */
export function mountWho(window: WhoHost, deps: WhoDeps): void {
  const host = window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const ways = waysOf(deps.ways, { start: deps.start, enter: (name) => enterOrRefuse(deps, name) });
  renderWithLanguage(window, window.ReactDOM.createRoot(host), (choice) =>
    window.React.createElement(window.Vikha.SignIn, { ways, ...choice }),
  );
}
