// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window an outside AI client opens (`/mcp/authorize`, or `/connect` after a sign-in from it): the design system's ClientConsent, mounted with
 * what the server says about the client's request.
 *
 * @remarks
 * The request is the window's own query string, as the client opened it; Allow and Cancel hand it on as is (the use
 * cases send the browser back to the client).
 */
import type { ReactElement } from 'react';
import type { ClientConsentProps } from '../../../design-system/index.d.ts';
import type { ConsentOpened } from '../application/consent.ts';
import type { ConsentChoice } from '../application/ports.ts';
import type { Host } from './ganttPage.ts';
import { inViewersLook, type LookHost } from './viewersLook.ts';

/** The part of the window the consent window mounts into and reads: `#root`, the viewer's look, the design system, the address. */
export interface ConsentHost extends LookHost {
  readonly document: LookHost['document'] & Host['document'];
  readonly ReactDOM: Host['ReactDOM'];
  readonly Vikha: LookHost['Vikha'] & { readonly ClientConsent: (props: ClientConsentProps) => ReactElement };
  readonly location: { readonly search: string };
}

/** What the consent window needs from the composition root: the window, and the use cases it calls. */
interface ConsentDeps {
  readonly window: ConsentHost;
  /** What to show for the request; null when the window asks the person to sign in instead. */
  readonly open: (request: string) => Promise<ConsentOpened | null>;
  readonly allow: (request: string, choice: ConsentChoice) => Promise<void>;
  readonly cancel: (request: string) => Promise<void>;
}

/**
 * Mount ClientConsent into `#root`, in the viewer's language and theme, once the server said what to show; refused
 * before asking when there is no `#root`, and not drawn when the person is asked to sign in there.
 */
export async function mountConsent(deps: ConsentDeps): Promise<void> {
  const { React, ReactDOM, Vikha, location } = deps.window;
  const host = deps.window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const request = location.search;
  const opened = await deps.open(request);
  if (opened === null) return;
  const props: ClientConsentProps = {
    ...opened,
    onAllow: ({ workspace, rights }) => deps.allow(request, { workspace, rights }),
    onCancel: () => {
      void deps.cancel(request);
    },
  };
  const page = inViewersLook(deps.window, () => React.createElement(Vikha.ClientConsent, props));
  ReactDOM.createRoot(host).render(page);
}
