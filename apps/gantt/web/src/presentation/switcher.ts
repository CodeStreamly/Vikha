// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher's actions: a pick and «Add» done at the server, the workspace shown opening meanwhile, and
 * the way back into a workspace whose sign-in ran out.
 */
import { addWorkspace, switchWorkspace, type Switching, type WorkspaceRow } from '../application/workspaces.ts';

/** The switcher as the page offers it: the workspaces read, and what a pick, «Add» and a sign-in that ran out do. */
export interface SwitcherHere {
  /** Every workspace this browser entered; null when the list could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  /** The workspace being opened; null when none is. */
  readonly opening: () => string | null;
  readonly onSwitch: (id: string) => void;
  /** Make a workspace under this name and open it; rejects with the reason when it was not made. */
  readonly onAdd: (name: string) => Promise<void>;
  /** Sign in again for a workspace whose sign-in ran out; null when the copy offers no account to sign in with. */
  readonly onSignIn: ((id: string) => void) | null;
}

/** What the switcher is wired to: switching at the server, the copy's ways to sign in, and starting a way. */
interface SwitcherDeps {
  readonly switching: Switching;
  readonly ways: readonly string[];
  readonly start: (way: string) => void;
  /** Draw the page again, so the switcher shows a workspace opening or stopping. */
  readonly redraw: () => void;
}

/** Signing in again for a workspace whose sign-in ran out: the account's way, when the copy offers it; else none. */
function againOf(at: SwitcherDeps): ((id: string) => void) | null {
  if (!at.ways.includes('google')) return null;
  return () => {
    at.start('google');
  };
}

/**
 * The switcher for this page: the workspaces as last read, a pick and «Add» done at the server and the page reloaded, and the
 * way back into a workspace whose sign-in ran out.
 *
 * @remarks
 * While a pick is at the server the switcher shows it opening; a refusal stops that, and the page stays. «Add» asks
 * the name in a window of its own, which waits for the workspace and says why there is none.
 */
export function switcherOf(rows: () => readonly WorkspaceRow[] | null, at: SwitcherDeps): SwitcherHere {
  let opening: string | null = null;
  const show = (shown: string | null): void => {
    opening = shown;
    at.redraw();
  };
  return {
    get rows() {
      return rows();
    },
    opening: () => opening,
    onSwitch: (id) => {
      show(id);
      void switchWorkspace(at.switching, id).then((didReload) => {
        if (!didReload) show(null);
      });
    },
    onAdd: (name) => addWorkspace(at.switching, name),
    onSignIn: againOf(at),
  };
}
