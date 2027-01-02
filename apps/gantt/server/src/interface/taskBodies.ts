// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends to make a task kept in Vikha (`POST /api/tasks`), to change one (`POST /api/tasks/<key>`), to
 * comment on one (`POST /api/tasks/<key>/comments`), to link two (`POST /api/task-links`) and to take a link away or put
 * it back (`POST /api/task-links/<id>`), validated strictly at the boundary.
 *
 * @remarks
 * A new task names its title, its project, its type and its status; a field left out is empty, and the id of its making
 * may be said, so one asked twice is made once. A change carries the
 * same fields twice, those that change and no other: as they were read (`was`) and as they are to be (`task`). Only a
 * change may say the days the work began and closed, null for the days Vikha counts. Either may name the links it makes,
 * the task itself `self` in them, and those it takes away, by their ids; a change may be of its links alone. `blocks`, the
 * keys of all the tasks it blocks, is the way in of before links.
 */
import type { CommentAdding, LinkEdits, TaskAdding, TaskChanging } from '@vikha/domain';
import { z } from 'zod';
import type { BlocksAsked } from '../domain/blocksAsked.ts';
import type { LinkAdding, LinkChanging, LinksSaid } from '../domain/savingLinks.ts';
import { read } from './bodies.ts';

/** The longest id of a link: a tracker's is made of two keys. */
const MAX_LINK = 200;

/** The longest id, title, one entry of a list, reason, and description or comment. */
const [MAX_ID, MAX_TITLE, MAX_ENTRY, MAX_REASON, MAX_TEXT] = [64, 500, 1000, 2000, 10_000];

/** The most entries of a list, and the hours a task may take, exclusive. */
const [MAX_ENTRIES, MAX_HOURS] = [200, 100_000];

/** The earliest day a task may name: the database keeps no day of the year 0. */
const FIRST_DAY = '1900-01-01';

/** Words of at most this many characters. */
function textOf(max: number): z.ZodString {
  return z.string().max(max);
}

/** An id or a key. */
const ID = textOf(MAX_ID).min(1);

/** A calendar day. */
const DAY = z.iso
  .date()
  .refine((day) => day >= FIRST_DAY, `no earlier than ${FIRST_DAY}`)
  .nullable();

/** Hours; what is wrong with fewer than none is the form's to say. */
const HOURS = z.number().lt(MAX_HOURS).nullable();

/** A list of short entries. */
const ENTRIES = z.array(textOf(MAX_ENTRY)).max(MAX_ENTRIES).nullable();

/** A link by its kind and the keys of its two tasks. */
const LINK = z.strictObject({ kind: ID, from: ID, to: ID });

/** The links of a task to make, and the ids of those to take away. */
export const LINKS = z.strictObject({
  add: z.array(LINK).max(MAX_ENTRIES),
  remove: z.array(textOf(MAX_LINK).min(1)).max(MAX_ENTRIES),
});

/** All the tasks one blocks, by their keys. */
export const BLOCKS = z.array(ID).max(MAX_ENTRIES);

/** The fields every new task names. */
const NAMED = { title: textOf(MAX_TITLE), project: ID.nullable(), kind: ID, state: ID };

/** The fields a new task may leave out. */
const SAID = {
  parent: ID.nullable().exactOptional(),
  blockedNote: textOf(MAX_REASON).nullable().exactOptional(),
  priority: ID.nullable().exactOptional(),
  labels: ENTRIES.exactOptional(),
  assignee: ID.nullable().exactOptional(),
  owner: ID.nullable().exactOptional(),
  start: DAY.exactOptional(),
  due: DAY.exactOptional(),
  notBefore: DAY.exactOptional(),
  notAfter: DAY.exactOptional(),
  estimate: HOURS.exactOptional(),
  remaining: HOURS.exactOptional(),
  ai: z.literal(true).nullable().exactOptional(),
  description: textOf(MAX_TEXT).nullable().exactOptional(),
  criteria: ENTRIES.exactOptional(),
  repo: textOf(MAX_TITLE).nullable().exactOptional(),
  components: ENTRIES.exactOptional(),
  agents: z.literal(false).nullable().exactOptional(),
};

/** What a body says of links, those of the tasks blocked among them; nothing when it says nothing. */
export function linksSaid(links: LinkEdits | undefined, blocks: BlocksAsked | undefined): LinksSaid {
  return links === undefined && blocks === undefined ? {} : { links: { ...links, ...(blocks && { blocks }) } };
}

/** Why, when it is said. */
const REASON = textOf(MAX_REASON).nullable();

/** A task to make. */
const ADD = z
  .strictObject({
    task: z.strictObject({ ...NAMED, ...SAID, blocks: BLOCKS.exactOptional() }),
    comment: REASON,
    id: z.uuid().exactOptional(),
    links: LINKS.exactOptional(),
  })
  .transform(({ task: { blocks, ...task }, links, ...asked }) => ({
    ...{ ...asked, task },
    ...linksSaid(links, blocks && { now: blocks }),
  }));

/** Some of the fields of a task: those a person or an agent may say of one, each within its bounds. */
export const SOME = z.strictObject({
  title: NAMED.title.exactOptional(),
  project: NAMED.project.exactOptional(),
  kind: NAMED.kind.exactOptional(),
  state: NAMED.state.exactOptional(),
  ...SAID,
});

/** The fields a change may be of: those of the form, and the days the work of the task began and closed. */
export const CHANGED = z.strictObject({ ...SOME.shape, began: DAY.exactOptional(), closed: DAY.exactOptional() });

/** The names of the fields read, in the order of their shape, whatever order they were sent in. */
function namesIn(fields: object): string {
  return Object.keys(fields).join();
}

/** The fields of a change as they are sent. */
const SENT = z.strictObject({ ...CHANGED.shape, blocks: BLOCKS.exactOptional() });

/** A task to change. */
const CHANGE = z
  .strictObject({ was: SENT, task: SENT, comment: REASON, links: LINKS.exactOptional() })
  .refine(({ was, task, links }) => namesIn(was) === namesIn(task) && (namesIn(task) !== '' || links !== undefined), {
    error: '«was» and «task» name the same fields, one at least unless links change',
  })
  .transform(({ was: { blocks: had, ...was }, task: { blocks, ...task }, links, comment }) => ({
    ...{ was, task, comment },
    ...linksSaid(links, blocks && { now: blocks, ...(had && { was: had }) }),
  }));

/** A comment to add. */
export const COMMENT = z.strictObject({ text: textOf(MAX_TEXT).trim().min(1), to: ID.exactOptional() });

/** A link to make. */
const LINK_ADD = z.strictObject({ link: LINK, comment: REASON });

/** What is done to a link that is there, or was. */
const LINK_CHANGE = z.strictObject({ action: z.enum(['link.remove', 'link.restore']), comment: REASON });

/** The reader of a body of this shape. */
function reading<Body>(shape: z.ZodType<Body>): (text: string) => Body {
  return (text) => read(shape, text);
}

/** The task to make, and why, as the page sends it. */
export const taskAdd = reading<TaskAdding & LinksSaid>(ADD);

/** The change of a task, and why, as the page sends it. */
export const taskChange = reading<TaskChanging & LinksSaid>(CHANGE);

/** The comment to add, as the page sends it. */
export const commentAdd = reading<CommentAdding>(COMMENT);

/** The link to make, and why, as the page sends it. */
export const linkAdd = reading<LinkAdding>(LINK_ADD);

/** What to do with a link, and why, as the page sends it. */
export const linkChange = reading<LinkChanging>(LINK_CHANGE);
