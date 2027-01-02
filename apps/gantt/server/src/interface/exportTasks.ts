// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task as an exported file holds it, a tracker's or one kept in Vikha, with its history and its comments, and a link
 * between two.
 */
import { TASK_FIELDS, WORK_MEANINGS } from '@vikha/domain';
import { z } from 'zod';
import { TASK_STATUSES } from '../common/workspaceSettings.ts';

/** Text that is there, and text or none. */
const SAID = z.string();
const TEXT = SAID.nullable();

/** Texts, and a number or none. */
const [TEXTS, NUMBER] = [z.array(SAID), z.number().nullable()];

/** Who made a change of a task, for whom, when and why. */
const MADE = { by: TEXT, agent: SAID.exactOptional(), comment: TEXT.exactOptional() };

/** A change of a task's day. */
const DATE_CHANGE = z.object({ field: z.enum(['start', 'due']), from: TEXT, to: TEXT, at: TEXT, ...MADE });

/** The fields a history names beside the planned days, in its own words for the type and the status; `blocks` of old. */
const FIELDS = z.enum([
  ...TASK_FIELDS.filter((field) => field !== 'start' && field !== 'due' && field !== 'kind' && field !== 'state'),
  ...(['type', 'status', 'epic', 'blocks', 'began', 'closed'] as const),
]);

/** A value of a field. */
const VALUE = z.union([SAID, z.number(), z.boolean(), TEXTS, z.null()]);

/** What a status meant. */
const MEANS = z.enum(WORK_MEANINGS).exactOptional();

/** A change of any other field. */
const FIELD_CHANGE = z.object({
  field: FIELDS,
  from: VALUE,
  to: VALUE,
  at: SAID,
  ...MADE,
  fromMeans: MEANS,
  toMeans: MEANS,
});

/** What is marked on a link or its line only where it is so. */
const MARK = z.literal(true).exactOptional();

/** A link of the task made or taken away. */
const LINK_CHANGE = z.object({
  field: z.literal('link'),
  ...{ link: SAID.exactOptional(), kind: SAID, name: TEXT, side: z.enum(['from', 'to']) },
  ...{ from: TEXT, to: TEXT, at: SAID, closed: MARK, known: MARK },
  ...MADE,
});

/** A link between two tasks. */
export const LINK = z.object({
  ...{ id: TEXT, kind: SAID, from: TEXT, to: TEXT, by: TEXT, at: TEXT, agent: SAID.exactOptional() },
  ...{ tracker: MARK, closed: MARK, open: z.boolean().exactOptional() },
});

/** A comment on a task. */
const COMMENT = z.object({
  ...{ id: SAID, at: SAID, by: SAID, text: SAID },
  ...{ agent: SAID.exactOptional(), to: SAID.exactOptional() },
});

/** What only a task kept in Vikha says. */
const KEPT = {
  ...{ kind: SAID.exactOptional(), kindName: TEXT.exactOptional() },
  ...{ state: SAID.exactOptional(), statusName: TEXT.exactOptional() },
  column: z.enum(['backlog', 'waiting']).nullable().exactOptional(),
  ...{ priority: TEXT.exactOptional(), priorityName: TEXT.exactOptional() },
  ...{ description: TEXT.exactOptional(), comments: z.array(COMMENT).exactOptional() },
  ...{ owner: TEXT.exactOptional(), notBefore: TEXT.exactOptional(), notAfter: TEXT.exactOptional() },
  ...{ estimateAt: TEXT.exactOptional(), remaining: NUMBER.exactOptional() },
  ai: z.literal(true).nullable().exactOptional(),
  ...{ criteria: TEXTS.nullable().exactOptional(), components: TEXTS.nullable().exactOptional() },
  repo: TEXT.exactOptional(),
  agents: z.literal(false).nullable().exactOptional(),
  agentsBy: z.object({ by: TEXT, at: SAID }).nullable().exactOptional(),
  made: z.object({ by: TEXT, at: SAID, comment: TEXT, agent: SAID.exactOptional() }).exactOptional(),
  formerKeys: TEXTS.exactOptional(),
};

/** A task. */
export const ITEM = z.object({
  key: SAID,
  type: z.enum(['epic', 'story', 'task', 'bug', 'subtask']),
  title: SAID,
  ...{ project: TEXT, parent: TEXT, epic: TEXT, start: TEXT, due: TEXT },
  status: z.enum(TASK_STATUSES),
  cat: z.enum(['todo', 'progress', 'done']),
  ...{ assignee: TEXT, estimate: NUMBER, spent: NUMBER },
  blocks: TEXTS,
  blockedBy: TEXTS.exactOptional(),
  created: TEXT,
  /** Absent in a file written before the plan told it. */
  began: TEXT.default(null),
  closed: TEXT,
  history: z.array(z.union([DATE_CHANGE, FIELD_CHANGE, LINK_CHANGE])),
  labels: TEXTS.nullable(),
  loe: z.boolean().exactOptional(),
  invoice: z.boolean().exactOptional(),
  blockedSince: SAID.exactOptional(),
  blockedNote: TEXT.exactOptional(),
  ...KEPT,
});
