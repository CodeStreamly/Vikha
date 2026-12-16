// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What Jira and the PM's payments file send, as far as the chart reads it.
 *
 * @remarks
 * Infrastructure validates every answer against these shapes (zod, `infrastructure/parse.ts`) before the domain sees
 * it; keys the chart does not read are dropped there. An optional key may also arrive as `undefined`, as a validator
 * writes it.
 */

/** A value of a select field, such as «Project». */
interface RawOption {
  value?: string | undefined;
}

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
  customfield_10044?: RawOption | null | undefined;
  customfield_10015?: string | null | undefined;
  labels?: string[] | undefined;
  created?: string | undefined;
  resolutiondate?: string | null | undefined;
  timeoriginalestimate?: number | null | undefined;
  timespent?: number | null | undefined;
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

/** Every key of a row of the payments file optional, and null or missing alike. */
type Loose<Row> = { [K in keyof Row]?: Row[K] | null | undefined };

/** An invoice row of the payments file. */
export type RawInvoice = Loose<{
  no: string;
  date: string;
  period: string;
  amount: number;
  currency: string;
  amount_usd: number;
  status: string;
  received_usd: number;
  paid_on: string;
}>;

/** A payment row of the payments file: who and what it is for, and its terms. */
export type RawPayment = { id: string; invoices?: RawInvoice[] | undefined } & Loose<{
  client: string;
  project: string;
  what: string;
  milestone_epic: string;
  jira_invoice: string;
  plan_status: string;
}> &
  Loose<{ trigger: string; terms_days: number; amount: number; currency: string; due_by_contract: string }>;

/** The PM's payments file. */
export interface RawPaymentsDoc {
  settings?:
    { rates_to_usd?: Record<string, number> | undefined; paid_when_received_share?: number | undefined } | undefined;
  payments?: RawPayment[] | undefined;
}
