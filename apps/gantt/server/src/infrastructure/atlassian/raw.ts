// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What Jira sends, as far as the chart reads it: an item, and what a site lists of its own besides its projects.
 *
 * @remarks
 * `../parse.ts` validates every answer against these shapes (zod) before the adapter reads it; keys the chart does
 * not read are dropped there. An optional key may also arrive as `undefined`, as a validator writes it.
 */
import { z } from 'zod';

/** A Jira user: a person (`accountType` «atlassian») or an app account. */
export interface RawUser {
  accountId?: string | undefined;
  displayName?: string | undefined;
  accountType?: string | undefined;
}

/** A node of an Atlassian Document Format body (a comment). */
export interface AdfNode {
  type?: string | undefined;
  text?: string | undefined;
  content?: AdfNode[] | undefined;
}

/** An issue link; exactly one of the two ends is present. */
interface RawLink {
  type?: { name?: string | undefined } | undefined;
  inwardIssue?: { key: string } | undefined;
  outwardIssue?: { key: string } | undefined;
}

/** A comment on an issue. */
interface RawComment {
  created?: string | undefined;
  body?: AdfNode | string | undefined;
}

/** The issue fields the chart reads. */
export interface RawFields {
  summary?: string | undefined;
  issuetype?: { name: string } | undefined;
  status?: { name?: string | undefined; statusCategory?: { key: string } | undefined } | undefined;
  assignee?: RawUser | null | undefined;
  updated?: string | undefined;
  duedate?: string | null | undefined;
  parent?: { key: string } | null | undefined;
  issuelinks?: RawLink[] | undefined;
  comment?: { comments?: RawComment[] | undefined } | undefined;
  labels?: string[] | undefined;
  created?: string | undefined;
  resolutiondate?: string | null | undefined;
  timeoriginalestimate?: number | null | undefined;
  timespent?: number | null | undefined;
  /** A field of the site's own (`customfield_…`), read through `textIn` or `optionIn`. */
  [field: string]: unknown;
}

/** A field's value when it is a text, else null. */
export function textIn(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** The text under this key of a field's value, else null. */
function textUnder(value: unknown, key: string): string | null {
  return typeof value === 'object' && value !== null ? textIn(Reflect.get(value, key)) : null;
}

/** The chosen value of a single-choice field, else null. */
export function optionIn(value: unknown): string | null {
  return textUnder(value, 'value');
}

/** What a field names: its id, which stays when it is renamed, and its name when the item was read. */
interface Named {
  readonly id: string;
  readonly name: string;
}

/** What a field's value names, its name under this key; null without a name or an id. */
function namedIn(value: unknown, key: string): Named | null {
  const [id, name] = [textUnder(value, 'id'), textUnder(value, key)];
  return id === null || name === null ? null : { id, name };
}

/** The chosen option of a single-choice field; null without one. */
export function choiceIn(value: unknown): Named | null {
  return namedIn(value, 'value');
}

/** Jira's own project of an item, from its field `project`; null in one read before it was asked for. */
export function ownProjectIn(value: unknown): Named | null {
  return namedIn(value, 'name');
}

/** One field change in an item's history. */
interface RawChange {
  field?: string | undefined;
  fieldId?: string | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
  fromString?: string | null | undefined;
  toString?: string | null | undefined;
}

/** One entry of an item's change history. */
export interface RawHistory {
  created?: string | undefined;
  author?: RawUser | undefined;
  items?: RawChange[] | undefined;
}

/** A worklog: who, when (the logger's own time), how long. */
export interface RawWorklog {
  author?: RawUser | undefined;
  started?: string | undefined;
  timeSpentSeconds?: number | undefined;
}

/** A Jira item with its history and worklogs, as the cache keeps it. */
export interface RawItem {
  key: string;
  fields?: RawFields | undefined;
  changelog?: { histories?: RawHistory[] | undefined; total?: number | undefined } | undefined;
  worklogs?: RawWorklog[] | undefined;
}

/** What kind of value a field holds. */
const FIELD_KIND = z.object({ type: z.string().optional() });

/** A field of the site, a standard one or one of its own. */
const SITE_FIELD = z.object({ id: z.string(), name: z.string().optional(), schema: FIELD_KIND.optional() });

/** The fields the site lists. */
export const SITE_FIELDS = z.array(SITE_FIELD);

/** A status of the site: its id, what it is called and its category. */
const SITE_STATUS = z.object({
  id: z.string(),
  name: z.string().optional(),
  statusCategory: z.object({ key: z.string() }).optional(),
});

/** The statuses the site lists. */
export const SITE_STATUSES = z.array(SITE_STATUS);
