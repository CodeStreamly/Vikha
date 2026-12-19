// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete (`/workspace/delete`): the design system's DecideForm, where the owner types the workspace's
 * name to delete it for good.
 */
import type { ReactElement } from 'react';
import type { Host } from './ganttPage.ts';
import { inViewersLook, type LookHost } from './viewersLook.ts';
import { DELETE_WORDS } from './pageWords.ts';

/** What DecideForm takes. */
type DecideFormProps = Parameters<Window['Vikha']['DecideForm']>[0];

/** The part of the window the page mounts into: `#root`, the viewer's look, React and the design system's DecideForm. */
export interface DeleteHost extends LookHost {
  readonly document: LookHost['document'] & Host['document'];
  readonly ReactDOM: Host['ReactDOM'];
  readonly Vikha: LookHost['Vikha'] & { readonly DecideForm: (props: DecideFormProps) => ReactElement };
}

/** What the page needs from the composition root: the window, and the use cases it calls. */
interface DeleteDeps {
  readonly window: DeleteHost;
  readonly open: () => Promise<boolean>;
  readonly remove: (name: string) => Promise<void>;
  readonly leave: () => void;
}

/**
 * Mount DecideForm into `#root` for a person who may see it; refused before asking when there is no `#root`.
 *
 * @knownIssue design - the workspace's delete is DecideForm with words of the page's own (a multi-line field for a
 * one-line name, no workspace named before the person types it, the copy's start shown after), not a window the
 * designer drew; the design's answer (WorkspaceDeletePage) is built next (#266)
 * @knownIssue sign-in - a person who signs in from here lands on the copy's start, not back on this page: the
 * sign-in always returns to `/` (#311)
 */
export async function mountDelete(deps: DeleteDeps): Promise<void> {
  const { React, ReactDOM, Vikha } = deps.window;
  const host = deps.window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  if (!(await deps.open())) return;
  const page = inViewersLook(deps.window, (lang) => {
    const words = DELETE_WORDS[lang];
    const props: DecideFormProps = {
      title: words.title,
      lead: words.lead,
      label: words.label,
      required: true,
      submitLabel: words.submit,
      danger: true,
      onSubmit: (text) => deps.remove(text),
      onCancel: deps.leave,
      onClose: deps.leave,
    };
    return React.createElement(Vikha.DecideForm, props);
  });
  ReactDOM.createRoot(host).render(page);
}
