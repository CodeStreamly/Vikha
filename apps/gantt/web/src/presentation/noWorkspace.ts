// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page at an address no workspace has (#385): the design system's NoWorkspacePage, leading to the person's own workspaces. */
import type { ReactElement } from 'react';
import { PICK_PAGE } from '../application/signInPage.ts';
import { mountInLook, type PageHost } from './viewersLook.ts';

/** What NoWorkspacePage takes. */
export type NoWorkspaceProps = Parameters<Window['Vikha']['NoWorkspacePage']>[0];

/** The part of the window the page mounts into: `#root`, the viewer's look, React, NoWorkspacePage and the address. */
type NowhereHost = PageHost<{ readonly NoWorkspacePage: (props: NoWorkspaceProps) => ReactElement }> & {
  readonly location: { readonly host: string; assign(url: string): void };
};

/**
 * Mount the page into `#root`, in the viewer's language and theme; its button opens the list of the person's workspaces
 * at `home`, the copy's own address.
 */
export function mountNoWorkspace(window: NowhereHost, home: string): void {
  const props: NoWorkspaceProps = {
    address: window.location.host,
    onHome: () => {
      window.location.assign(`${home}${PICK_PAGE}`);
    },
  };
  mountInLook(window, () => window.React.createElement(window.Vikha.NoWorkspacePage, props));
}
