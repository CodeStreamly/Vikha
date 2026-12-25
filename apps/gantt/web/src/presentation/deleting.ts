// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete in its settings over the plan, for its owner: whether it is the copy's last, which the ask says
 * before and after (#464), as the copy stands at that moment.
 *
 * @remarks
 * A page is told of no other workspace made or deleted, so what it read as it opened may be untrue by the time the ask
 * is opened: it is read again then. Once deleted, the server's answer to the delete is what is said.
 */
import { showAgain, type EnteredWorkspaces } from '../application/enteredWorkspaces.ts';
import { deleteWorkspace, type DeletePorts } from '../application/workspaceDelete.ts';
import type { OwnerActs } from './workspaceSetup.ts';

/** The part of the window where a press is heard, before the page's own parts hear it. */
interface PressedWindow {
  readonly document: {
    addEventListener(
      type: 'click',
      heard: (press: { readonly target: unknown }) => void,
      options: { readonly capture: true },
    ): void;
  };
}

/** The button that opens the ask, as the design system draws it. */
const ASK = '.vk-wsdel__row .vk-btn';

/** Whether what was pressed is an element of the page, which knows what it is in. */
function isElement(target: unknown): target is { closest(selector: string): object | null } {
  return typeof target === 'object' && target !== null && 'closest' in target;
}

/** What the delete goes through, and the draw that shows what it left. */
interface DeletingPorts extends DeletePorts {
  readonly redraw: () => void;
}

/**
 * What the owner alone does in the settings of this page's workspace; `entered` are the workspaces the page shows.
 *
 * @remarks
 * The press is heard before the design system's own part, which takes the button off the page as it opens the ask. What
 * the delete left is shown before it is answered, since the ask then closes on what the page was last told.
 *
 * @knownIssue design - the ask is found by its markup until GanttApp tells the page that it is opened (#752)
 */
export function ownerActsIn(window: PressedWindow, entered: EnteredWorkspaces, ports: DeletingPorts): OwnerActs {
  const { redraw } = ports;
  const heard = ({ target }: { readonly target: unknown }): void => {
    if (isElement(target) && target.closest(ASK) !== null) void showAgain(entered, ports);
  };
  window.document.addEventListener('click', heard, { capture: true });
  return {
    redraw,
    remove: async (asked) => {
      const deleted = await deleteWorkspace(ports, asked);
      entered.keepLast(deleted.last);
      redraw();
      return deleted;
    },
  };
}
