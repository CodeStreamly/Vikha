// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete (`/workspace/delete`): the design system's WorkspaceDeletePage, where the owner types the
 * workspace's name to delete it for good; anybody else is told whom to ask.
 */
import type { ReactElement } from 'react';
import type { Deleted, Deleting } from '../application/workspaceDelete.ts';
import { mountInLook, pageRoot, type PageHost } from './viewersLook.ts';

/** What WorkspaceDeletePage takes. */
export type DeletePageProps = Parameters<Window['Vikha']['WorkspaceDeletePage']>[0];

/** The part of the window the page mounts into: `#root`, the viewer's look, React and WorkspaceDeletePage. */
export type DeleteHost = PageHost<{ readonly WorkspaceDeletePage: (props: DeletePageProps) => ReactElement }>;

/** What the page needs from the composition root: the window, and the use cases it calls. */
interface DeleteDeps {
  readonly window: DeleteHost;
  /** What the form is told; null when none is shown. */
  readonly open: () => Promise<Deleting | null>;
  /** The delete itself, answering whether it was the copy's last; a rejection is the reason the form says. */
  readonly remove: (workspace: Parameters<DeletePageProps['onDelete']>[0]) => Promise<Deleted>;
}

/**
 * Mount the page into `#root` for a person who may see it; refused before asking when there is no `#root`.
 *
 * @remarks
 * Cancelling deletes nothing and stays: the page then says so, as an agent may have opened it in a window of its own.
 * Once deleted, the page is drawn again before the form hears it: its last sentence says whether the copy is empty by
 * the workspace it is given, and only the server's answer knows (#464).
 */
export async function mountDelete({ window, open, remove }: DeleteDeps): Promise<void> {
  pageRoot(window);
  const shown = await open();
  if (shown === null) return;
  const { person, workspace, role } = shown;
  const draw = (last: boolean): void => {
    const props: DeletePageProps = {
      person: { name: person.name, email: person.email },
      workspace: { ...workspace, last },
      role,
      onDelete: async (asked) => {
        const deleted = await remove(asked);
        draw(deleted.last);
        return deleted;
      },
    };
    mountInLook(window, () => window.React.createElement(window.Vikha.WorkspaceDeletePage, props));
  };
  draw(workspace.last);
}
