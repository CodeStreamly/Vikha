// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete in its settings over the plan, for its owner: whether it is the copy's last, which the ask says
 * (#464), as the copy stands at that moment.
 *
 * @remarks
 * A page is told of no other workspace made or deleted, so what it read as it opened may be untrue by the time the ask
 * is opened: it is asked again then. Once deleted, the server's answer to the delete is what is said.
 */
import type { EnteredWorkspaces } from '../application/enteredWorkspaces.ts';
import { reported } from '../application/reporting.ts';
import { deleteWorkspace, type DeletePorts } from '../application/workspaceDelete.ts';
import type { OwnerActs } from './workspaceSetup.ts';

/** What the delete goes through, and the draw that shows the plan without its example. */
interface DeletingPorts extends DeletePorts {
  readonly redraw: () => void;
}

/** What the owner alone does in the settings of this page's workspace; `entered` are the workspaces the page shows. */
export function ownerActsIn(entered: EnteredWorkspaces, ports: DeletingPorts): OwnerActs {
  return {
    redraw: ports.redraw,
    ask: async () => ({
      last: await reported(ports.reporter, "ask whether the workspace is the copy's last", () => entered.isLast()),
    }),
    remove: (asked) => deleteWorkspace(ports, asked),
  };
}
