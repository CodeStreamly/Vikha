// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's address in its settings (#387): what follows its own part, whether another is free, and the workspace
 * opened at the new one once it is saved.
 *
 * @remarks
 * Shown to everyone who may see the settings; the design system lets the owner alone change it, and the server refuses
 * anyone else.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { askAddress, endingOf, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';

/** The part of a browser's address that says which page of the copy it is at. */
type At = Pick<Location, 'pathname' | 'search' | 'hash'>;

/** What the address needs: the server that says whether one is free, the workspaces as the page shows them now, and the way to one's own address. */
interface MoveDeps {
  readonly source: Pick<WorkspaceSource, 'isFree'>;
  readonly reporter: ErrorReporter;
  /** Null when they could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  readonly window: { readonly location: At };
  readonly go: (url: string) => void;
}

/** The page the person is at, at another origin. */
function samePageAt(origin: string, { pathname, search, hash }: At): string {
  return Object.assign(new URL(origin), { pathname, search, hash }).href;
}

/** The settings with the workspace's address in them; as they are where the copy gives no addresses, or nothing is saved. */
export function withAddress<Setup extends Pick<GanttAppProps, 'workspaceSetup' | 'onWorkspaceSave'>>(
  setup: Setup,
  { source, reporter, rows, window, go }: MoveDeps,
): Setup & Pick<GanttAppProps, 'workspaceAddress'> {
  const [ending, { workspaceSetup, onWorkspaceSave }] = [endingOf(rows), setup];
  if (ending === null || !onWorkspaceSave) return setup;
  const held = workspaceSetup?.address;
  return {
    ...setup,
    workspaceAddress: { ending, onCheck: (address) => askAddress({ source, reporter }, address) },
    onWorkspaceSave: async (next, change) => {
      const saved = await onWorkspaceSave(next, change);
      if (saved.address !== undefined && saved.address !== held) {
        go(samePageAt(`https://${saved.address}${ending}`, window.location));
      }
      return saved;
    },
  };
}
