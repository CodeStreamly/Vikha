// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit to a copy on its own machine: its one person types a name and is in, or signs in with Google when
 * the copy offers it, then the page opens on the chart.
 *
 * @remarks
 * Drawn only from the design system's parts: a Dialog holding the name's TextInput, a StateView with the reason when
 * entering was refused, the GoogleButton when Google sign-in is set up, and the Button that enters. The page is drawn
 * again on every change.
 *
 * @knownIssue design - the design system has no first-visit screen for a local copy (a name, no password, Google
 * beside it when set up), so it is composed from Dialog, TextInput, StateView, GoogleButton and Button, in the
 * viewer's language and theme (`viewersLook.ts`), and its Dialog's close does nothing, as there is nothing behind it to go back to;
 * project/dialogs/ask-2026-12-18-local-entry.json (#310)
 */
import type { Fragment, ReactElement, ReactNode } from 'react';
import type { ButtonProps, DialogProps, StateViewProps, TextInputProps } from '../../../design-system/index.d.ts';
import type { Host } from './ganttPage.ts';
import { inViewersLook, type LookHost } from './viewersLook.ts';
import { WHO_WORDS, type WhoWords } from './pageWords.ts';

/** The GoogleButton's props the first visit sets. */
interface GoogleProps {
  readonly onClick: () => void;
}

/** The part of the window the first visit mounts into: `#root`, the viewer's look, React and the parts it uses. */
export interface WhoHost {
  readonly document: Host['document'] & LookHost['document'];
  matchMedia: LookHost['matchMedia'];
  readonly ReactDOM: Host['ReactDOM'];
  readonly React: LookHost['React'] & {
    createElement<P extends object>(type: (props: P) => ReactElement, props: P): ReactElement;
    createElement(type: typeof Fragment, props: null, ...children: ReactNode[]): ReactElement;
    readonly Fragment: typeof Fragment;
  };
  readonly Vikha: LookHost['Vikha'] & {
    readonly Dialog: (props: DialogProps) => ReactElement;
    readonly TextInput: (props: TextInputProps) => ReactElement;
    readonly StateView: (props: StateViewProps) => ReactElement;
    readonly GoogleButton: (props: GoogleProps) => ReactElement;
    readonly Button: (props: ButtonProps) => ReactElement;
  };
}

/** The first visit as it stands: the name typed, the last refusal, and whether entering is under way. */
export interface WhoState {
  readonly name: string;
  readonly error: string | null;
  readonly isBusy: boolean;
}

/** The parts the first visit draws (null: not shown). */
interface WhoParts {
  readonly name: TextInputProps;
  readonly refusal: StateViewProps | null;
  readonly google: GoogleProps | null;
  readonly enter: Omit<ButtonProps, 'children'>;
}

/** The first visit before anything is done: no name, no refusal, nothing under way. */
export const FIRST_STATE: WhoState = { name: '', error: null, isBusy: false };

/** The parts drawn for this state in these words, the name handed to `set`, the Button to `submit`, Google when offered. */
export function whoParts(
  state: WhoState,
  on: { set: (next: Partial<WhoState>) => void; submit: () => void; google: (() => void) | null },
  words: WhoWords,
): WhoParts {
  return {
    name: {
      label: words.label,
      value: state.name,
      kind: 'text',
      onChange: (name) => {
        on.set({ name, error: null });
      },
    },
    refusal: state.error === null ? null : { kind: 'error', title: words.refused, body: state.error },
    google: on.google === null ? null : { onClick: on.google },
    enter: { kind: 'primary', busy: state.isBusy, onClick: on.submit },
  };
}

/** The Dialog holding the parts, in these words. */
function drawn(window: WhoHost, parts: WhoParts, words: WhoWords): ReactElement {
  const { React, Vikha } = window;
  const shown = [
    React.createElement(Vikha.TextInput, parts.name),
    parts.refusal === null ? null : React.createElement(Vikha.StateView, parts.refusal),
    parts.google === null ? null : React.createElement(Vikha.GoogleButton, parts.google),
  ];
  const foot = React.createElement(Vikha.Button, { ...parts.enter, children: words.enter });
  const children = React.createElement(React.Fragment, null, ...shown);
  return React.createElement(Vikha.Dialog, { title: words.title, onClose: () => undefined, foot, children });
}

/** What the first visit needs: how to enter (null once entered, else the reason), what follows, the ways to sign in. */
interface WhoDeps {
  readonly enter: (name: string) => Promise<string | null>;
  readonly entered: () => void;
  /** The ways of signing in the copy offers besides the name; Google's is the one drawn. */
  readonly ways: readonly string[];
  /** Start signing in this way. */
  readonly start: (way: string) => void;
}

/** Google's start when the copy offers it, else null. */
function googleOf(deps: WhoDeps): (() => void) | null {
  return deps.ways.includes('google')
    ? () => {
        deps.start('google');
      }
    : null;
}

/** Mount the first visit into `#root`. */
export function mountWho(window: WhoHost, deps: WhoDeps): void {
  const host = window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const root = window.ReactDOM.createRoot(host);
  let state = FIRST_STATE;
  const google = googleOf(deps);
  function set(next: Partial<WhoState>): void {
    state = { ...state, ...next };
    const page = inViewersLook(window, (lang) => {
      const words = WHO_WORDS[lang];
      return drawn(window, whoParts(state, { set, submit, google }, words), words);
    });
    root.render(page);
  }
  function submit(): void {
    set({ isBusy: true, error: null });
    void deps.enter(state.name).then((reason) => {
      if (reason === null) deps.entered();
      else set({ isBusy: false, error: reason });
    });
  }
  set({});
}
