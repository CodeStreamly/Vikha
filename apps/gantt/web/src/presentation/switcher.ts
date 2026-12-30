// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher's actions: a pick done at the server, the workspace shown opening meanwhile, «Add», and the way
 * back into a workspace whose sign-in ran out.
 */
import { makesWorkspaces, type PageSession } from '../application/session.ts';
import { switchWorkspace, type Switching, type WorkspaceRow } from '../application/workspaces.ts';

/** The switcher as the page offers it: the workspaces read, and what a pick, «Add» and a sign-in that ran out do. */
export interface SwitcherHere {
  /** Every workspace this browser entered; null when the list could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  /** The workspace being opened; null when none is. */
  readonly opening: () => string | null;
  readonly onSwitch: (id: string) => void;
  /** Open the steps of making a workspace (presentation/workspaceSteps.ts); null for whoever makes none here. */
  readonly onAdd: (() => void) | null;
  /** Sign in again for a workspace whose sign-in ran out; null when the copy offers no account to sign in with. */
  readonly onSignIn: ((id: string) => void) | null;
}

/** What the switcher is wired to: switching at the server, whose page it is, starting a way to sign in, «Add». */
interface SwitcherDeps {
  readonly switching: Switching;
  /** The ways the copy signs in by, and whether the person is told the copy is not their own, or makes theirs in it. */
  readonly session: Pick<PageSession, 'ways' | 'isCopyOwner' | 'canMakeWorkspaces'>;
  readonly start: (way: string) => void;
  readonly add: () => void;
  /** Draw the page again, so the switcher shows a workspace opening or stopping. */
  readonly redraw: () => void;
}

/** Signing in again for a workspace whose sign-in ran out: the account's way, when the copy offers it; else none. */
export function againOf(at: Pick<SwitcherDeps, 'session' | 'start'>): ((id: string) => void) | null {
  if (!at.session.ways.includes('google')) return null;
  return () => {
    at.start('google');
  };
}

/**
 * The switcher for this page: the workspaces as last read, a pick done at the server and the page reloaded, «Add», and
 * the way back into a workspace whose sign-in ran out.
 *
 * @remarks
 * While a pick is at the server the switcher shows it opening; a refusal stops that, and the page stays.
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
    onAdd: makesWorkspaces(at.session) ? at.add : null,
    onSignIn: againOf(at),
  };
}
