// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading what the server answers to a save of a task kept in Vikha, or of a link between two of them: each answer whole
 * enough to be drawn and saved again, or null.
 */
import type { LinkWrong } from '@vikha/domain';
import type { TaskLink } from '../../../design-system/index.d.ts';
import type { WindowTask } from '../application/ownTaskChange.ts';
import type { SavedLink, SavedLinks, SavedTask } from '../application/taskLinks.ts';
import { LinkRefusedError, type LinkRefused } from '../application/taskRefusals.ts';
import { everyOf, fieldOf, isTextOrNull, listUnder, oneOf, textOf } from './serverAnswer.ts';

/** What every task says in text. */
const TEXTS = ['key', 'title', 'type', 'status', 'cat', 'kind', 'state'] as const;

/** What a link says in text, or says is not known or closed to the reader. */
const LINK_TEXTS = ['id', 'from', 'to', 'by', 'at'] as const;

/** Why a link may be refused. */
const LINK_WRONGS: readonly LinkWrong[] = ['gone', 'forbidden', 'tracker', 'self', 'own', 'twice', 'circle'];

/** Whether a value is a task whole enough to be drawn and changed again. */
export function isTask(value: unknown): value is WindowTask {
  return TEXTS.every((key) => textOf(value, key) !== null) && Array.isArray(fieldOf(value, 'history'));
}

/** Whether a value is a link whole enough to be drawn and taken away. */
function isLink(value: unknown): value is TaskLink {
  return textOf(value, 'kind') !== null && LINK_TEXTS.every((key) => isTextOrNull(fieldOf(value, key)));
}

/** The tasks a save changed besides the one it was of. */
const movedOf = (value: unknown): WindowTask[] | null =>
  everyOf(fieldOf(value, 'moved'), (task) => (isTask(task) ? task : null));

/** What a save did with a task's links. */
function linkedOf(value: unknown): SavedLinks | null {
  const made = everyOf(fieldOf(value, 'made'), (link) => (isLink(link) ? link : null));
  const removed = everyOf(fieldOf(value, 'removed'), (id) => (typeof id === 'string' ? id : null));
  const moved = movedOf(value);
  return made && removed && moved && { made, removed, moved };
}

/** The task an answer holds, with what the save did with its links when it changed any. */
export function savedTaskOf(body: unknown): SavedTask | null {
  const [task, told] = [fieldOf(body, 'task'), fieldOf(body, 'linked')];
  if (!isTask(task) || told === undefined) return isTask(task) ? task : null;
  const linked = linkedOf(told);
  return linked && { ...task, linked };
}

/** The link an answer holds, with both its tasks. */
export function savedLinkOf(body: unknown): SavedLink | null {
  const [link, moved] = [fieldOf(body, 'link'), movedOf(body)];
  return isLink(link) && moved ? { link, moved } : null;
}

/** What a refusal says of the link besides its kind: the circle's tasks, the link there is, which one of a form's it is. */
function toldOf(body: unknown): LinkRefused {
  const [keys, link, of] = [listUnder(body, 'keys'), fieldOf(body, 'link'), fieldOf(body, 'of')];
  return {
    ...(keys?.every(isTextOrNull) && { keys: [...keys] }),
    ...(isLink(link) && { link }),
    ...(fieldOf(body, 'field') === 'links' && { field: 'links' }),
    ...((typeof of === 'number' || typeof of === 'string') && { of }),
  };
}

/** The refusal of a link in this body, said in these words; null when it refuses anything else. */
export function linkRefusalOf(body: unknown, message: string): LinkRefusedError | null {
  const [kind, field] = [oneOf(LINK_WRONGS, fieldOf(body, 'kind')), textOf(body, 'field')];
  return kind === null || (field !== null && field !== 'links')
    ? null
    : new LinkRefusedError(kind, message, toldOf(body));
}
