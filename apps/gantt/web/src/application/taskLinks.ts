// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One link between two tasks made, taken away or put back in a task's window (GanttApp's onLinkSave), turned into what
 * the server is asked.
 *
 * @remarks
 * The links of a form go with the save of its task (`ownTaskChange.ts`). Either way the answer names the other tasks the
 * act changed, each with its new line of the history, and GanttApp puts them and the links into its plan.
 */
import type { GanttAppProps, LinksSaved, TaskLink } from '../../../design-system/index.d.ts';
import type { WindowTask } from './ownTaskChange.ts';
import { LinkRefusedError } from './taskRefusals.ts';

/** GanttApp's save of one link. */
type OnLinkSave = NonNullable<GanttAppProps['onLinkSave']>;

/** The link as GanttApp hands it: its kind, its two tasks, and the id it has unless it is a new one. */
export type WindowLink = Parameters<OnLinkSave>[0];

/** What is done to it, and why. */
export type WindowLinkChange = Pick<Parameters<OnLinkSave>[1], 'action' | 'comment'>;

/** A link to make, and why. */
export interface LinkMaking {
  readonly link: Pick<TaskLink, 'kind' | 'from' | 'to'>;
  readonly comment: string | null;
}

/** A link to take away, or to put back under its own id, and why. */
export interface LinkChanging {
  readonly action: 'link.remove' | 'link.restore';
  readonly comment: string | null;
}

/** The link as it is after the act, one taken away as it was, and both its tasks with their new line of the history. */
export interface SavedLink {
  readonly link: TaskLink;
  readonly moved: WindowTask[];
}

/** What the save of a task did with its links: those made, the ids of those gone, and the other tasks it changed. */
export type SavedLinks = Omit<LinksSaved, 'moved'> & { readonly moved: WindowTask[] };

/** The task as kept, and what its save did with its links when it changed any. */
export type SavedTask = WindowTask & { readonly linked?: SavedLinks };

/**
 * The links between tasks, at the server.
 *
 * @remarks
 * Each request rejects with a {@link LinkRefusedError} when the link cannot be so, with a `LostAnswerError` when it is not
 * known whether it was kept, else with the reason to show.
 */
export interface TaskLinksStore {
  addLink(asked: LinkMaking): Promise<SavedLink>;
  changeLink(id: string, asked: LinkChanging): Promise<SavedLink>;
}

/** What a link with no id is refused with: GanttApp then reads the plan again. */
const NAMELESS = 'This link is no longer here';

/** Ask the server for what GanttApp did to the link. */
export function linkSaved(
  store: TaskLinksStore,
  { id = null, kind, from, to }: WindowLink,
  { action, comment: said }: WindowLinkChange,
): Promise<SavedLink> {
  const comment = said.trim() || null;
  if (action === 'link.add') return store.addLink({ link: { kind, from, to }, comment });
  return id === null
    ? Promise.reject(new LinkRefusedError('gone', NAMELESS))
    : store.changeLink(id, { action, comment });
}
