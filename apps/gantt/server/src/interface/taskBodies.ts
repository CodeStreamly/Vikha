// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends to make a task kept in Vikha (`POST /api/tasks`), to change one (`POST /api/tasks/<key>`) and to
 * comment on one (`POST /api/tasks/<key>/comments`), validated strictly at the boundary.
 *
 * @remarks
 * A new task names its title, its project, its type and its status; a field left out is empty, and the id of its making
 * may be said, so one asked twice is made once. A change carries the
 * same fields twice, those that change and no other: as they were read (`was`) and as they are to be (`task`). Only a
 * change may say the days the work began and closed, null for the days Vikha counts.
 */
import type { CommentAdding, TaskAdding, TaskChanging } from '@vikha/domain';
import { z } from 'zod';
import { read } from './bodies.ts';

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
  blocks: z.array(ID).max(MAX_ENTRIES).exactOptional(),
  ai: z.literal(true).nullable().exactOptional(),
  description: textOf(MAX_TEXT).nullable().exactOptional(),
  criteria: ENTRIES.exactOptional(),
  repo: textOf(MAX_TITLE).nullable().exactOptional(),
  components: ENTRIES.exactOptional(),
  agents: z.literal(false).nullable().exactOptional(),
};

/** Why, when it is said. */
const REASON = textOf(MAX_REASON).nullable();

/** A task to make. */
const ADD = z.strictObject({
  task: z.strictObject({ ...NAMED, ...SAID }),
  comment: REASON,
  id: z.uuid().exactOptional(),
});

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

/** A task to change. */
const CHANGE = z
  .strictObject({ was: CHANGED, task: CHANGED, comment: REASON })
  .refine(({ was, task }) => namesIn(task) !== '' && namesIn(was) === namesIn(task), {
    error: '«was» and «task» name the same fields, one at least',
  });

/** A comment to add. */
export const COMMENT = z.strictObject({ text: textOf(MAX_TEXT).trim().min(1), to: ID.exactOptional() });

/** The reader of a body of this shape. */
function reading<Body>(shape: z.ZodType<Body>): (text: string) => Body {
  return (text) => read(shape, text);
}

/** The task to make, and why, as the page sends it. */
export const taskAdd = reading<TaskAdding>(ADD);

/** The change of a task, and why, as the page sends it. */
export const taskChange = reading<TaskChanging>(CHANGE);

/** The comment to add, as the page sends it. */
export const commentAdd = reading<CommentAdding>(COMMENT);
