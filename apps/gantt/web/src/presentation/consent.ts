// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window an outside AI client opens (`/mcp/authorize`, or `/connect` after a sign-in from it): the design
 * system's ClientConsent, mounted with what the server says about the client's request.
 *
 * @remarks
 * The request is the window's own query string without what a sign-in told of itself in it, which leaves the address;
 * Allow and Cancel hand it on (the use cases send the browser back to the client). «Sign in» leaves the window with what
 * was chosen kept in this tab, and ends on `/connect` with the same request, where the choice is taken up.
 */
import type { ReactElement } from 'react';
import { CONSENT_PAGE } from '@vikha/domain';
import type { ClientConsentProps, ClientSpace } from '../../../design-system/index.d.ts';
import { chosenIn, liveIn, unmarked, type AwayChoice, type CameBack } from '../application/awayChoice.ts';
import { ChoiceChangedError, ClientGoneError, type ConsentChoice, type ConsentOpened } from '../application/consent.ts';
import { pageAt, strangerIn } from '../application/signInPage.ts';
import type { Host } from './host.ts';
import { inViewersLook, type LookHost } from './viewersLook.ts';

/** The part of the window the consent window mounts into and reads: `#root`, the viewer's look, the design system, the address. */
export interface ConsentHost extends LookHost {
  readonly document: LookHost['document'] & Host['document'];
  readonly ReactDOM: Host['ReactDOM'];
  readonly Vikha: LookHost['Vikha'] & { readonly ClientConsent: (props: ClientConsentProps) => ReactElement };
  readonly location: { readonly pathname: string; readonly search: string };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
}

/** What the consent window needs from the composition root: the window, and the use cases it calls. */
interface ConsentDeps {
  readonly window: ConsentHost;
  /**
   * What to show for the request, on the page a sign-in from it ends on; null when the window asks the person to sign in
   * instead.
   */
  readonly open: (request: string, at: CameBack & { readonly page: string }) => Promise<ConsentOpened | null>;
  readonly allow: (request: string, choice: ConsentChoice) => Promise<void>;
  readonly cancel: (request: string) => Promise<void>;
  /** Leave for a sign-in this way, with this choice kept. */
  readonly signIn: (way: string, left: AwayChoice) => void;
}

/** The client's request in the window's query, and how a sign-in from the window came back to it. */
function requestIn(search: string): CameBack & { readonly request: string } {
  const { page, isMarked } = unmarked(pageAt('', search));
  const hasSignedIn = isMarked && !new URLSearchParams(search).has('signIn');
  return { request: page, hasSignedIn, stranger: isMarked ? strangerIn(search) : null };
}

/** The window as opened, drawn again when the client proves to be gone: its props. */
function propsOf(deps: ConsentDeps, request: string, { way, ...opened }: ConsentOpened): ClientConsentProps {
  let rows: readonly ClientSpace[] = opened.workspaces;
  const onSignIn = (way: string): NonNullable<ClientConsentProps['onSignIn']> => {
    return async (asked, { workspaces }) => {
      const at = { page: pageAt(CONSENT_PAGE, request), workspace: opened.workspace ?? null, asked, client: null };
      await Promise.resolve();
      deps.signIn(way, { ...at, live: liveIn(rows), chosen: chosenIn(workspaces), came: null });
    };
  };
  return {
    ...opened,
    onAllow: async ({ workspaces }) => {
      try {
        await deps.allow(request, { workspaces: chosenIn(workspaces) });
      } catch (error: unknown) {
        if (error instanceof ChoiceChangedError) rows = error.workspaces;
        throw error;
      }
    },
    ...(way !== null && { onSignIn: onSignIn(way) }),
    onCancel: () => {
      void deps.cancel(request);
    },
  };
}

/**
 * Mount ClientConsent into `#root`, in the viewer's language and theme, once the server said what to show; refused
 * before asking when there is no `#root`, and not drawn when the person is asked to sign in there.
 *
 * @remarks
 * What a sign-in told leaves the address once the window can ask: one that cannot is read again with it, the choice waiting still.
 */
export async function mountConsent(deps: ConsentDeps): Promise<void> {
  const { React, ReactDOM, Vikha, location, history } = deps.window;
  const host = deps.window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const { request, ...back } = requestIn(location.search);
  const opened = await deps.open(request, { page: pageAt(CONSENT_PAGE, request), ...back });
  if (opened === null) return;
  if (opened.state === undefined) history.replaceState(null, '', `${location.pathname}${request}`);
  const root = ReactDOM.createRoot(host);
  const draw = (props: ClientConsentProps): void => {
    root.render(inViewersLook(deps.window, () => React.createElement(Vikha.ClientConsent, props)));
  };
  const props = propsOf(deps, request, opened);
  const onAllow: ClientConsentProps['onAllow'] = async (choice) => {
    try {
      await props.onAllow(choice);
    } catch (error: unknown) {
      if (error instanceof ClientGoneError) draw({ ...props, state: 'gone' });
      throw error;
    }
  };
  draw({ ...props, onAllow });
}
