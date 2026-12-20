// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher's actions: a pick and «Add» done at the server, the workspace shown opening meanwhile, and
 * the way back into a workspace whose sign-in ran out.
 */
import type { GanttLang, GanttSettingsShape, Lang } from '../../../design-system/index.d.ts';
import { addWorkspace, switchWorkspace, type Switching, type WorkspaceRow } from '../application/workspaces.ts';

/** The switcher as the page offers it: the workspaces read, and what a pick, «Add» and a sign-in that ran out do. */
export interface SwitcherHere {
  /** Every workspace this browser entered; null when the list could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  /** The workspace being opened, or {@link ADDING} while one is made; null when none is. */
  readonly opening: () => string | null;
  readonly onSwitch: (id: string) => void;
  readonly onAdd: () => void;
  /** Sign in again for a workspace whose sign-in ran out; null when the copy offers no account to sign in with. */
  readonly onSignIn: ((id: string) => void) | null;
}

/** The part of the window the switcher needs: the viewer's language and the design system's words in it. */
interface SwitcherHost {
  readonly Vikha: {
    readonly GanttSettings: { load(): Pick<GanttSettingsShape, 'lang'> };
    readonly GanttI18n: { make(lang: Lang): Pick<GanttLang, 't'> };
  };
}

/** What the switcher is wired to: switching at the server, the copy's ways to sign in, the window, and starting a way. */
interface SwitcherDeps {
  readonly switching: Switching;
  readonly ways: readonly string[];
  readonly window: SwitcherHost;
  readonly start: (way: string) => void;
  /** Draw the page again, so the switcher shows a workspace opening or stopping. */
  readonly redraw: () => void;
}

/** What the switcher shows opening while «Add» makes a workspace that has no id yet. */
const ADDING = 'new';

/**
 * The name «Add» gives a new workspace: the design system's own «New workspace», in the viewer's language.
 *
 * @remarks
 * GanttApp's «Add» asks for no name; the owner renames the workspace in its settings.
 *
 * @knownIssue design - «Add» asks no name; the page names the workspace «New workspace» (#358)
 */
function newWorkspaceName(window: SwitcherHost): string {
  const { lang } = window.Vikha.GanttSettings.load();
  return window.Vikha.GanttI18n.make(lang).t('ws.add');
}

/** Signing in again for a workspace whose sign-in ran out: the account's way, when the copy offers it; else none. */
function againOf(at: SwitcherDeps): ((id: string) => void) | null {
  if (!at.ways.includes('google')) return null;
  return () => {
    at.start('google');
  };
}

/**
 * The switcher for this page: the workspaces read, a pick and «Add» done at the server and the page reloaded, and the
 * way back into a workspace whose sign-in ran out.
 *
 * @remarks
 * While a pick or «Add» is at the server the switcher shows it opening; a refusal stops that, and the page stays.
 */
export function switcherOf(rows: readonly WorkspaceRow[] | null, at: SwitcherDeps): SwitcherHere {
  let opening: string | null = null;
  const show = (shown: string | null): void => {
    opening = shown;
    at.redraw();
  };
  const under = (shown: string, change: () => Promise<boolean>): void => {
    show(shown);
    void change().then((didReload) => {
      if (!didReload) show(null);
    });
  };
  return {
    rows,
    opening: () => opening,
    onSwitch: (id) => {
      under(id, () => switchWorkspace(at.switching, id));
    },
    onAdd: () => {
      under(ADDING, () => addWorkspace(at.switching, newWorkspaceName(at.window)));
    },
    onSignIn: againOf(at),
  };
}
