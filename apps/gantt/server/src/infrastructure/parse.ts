// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The boundary: every byte from Jira, Confluence, the calendar and the files on disk is validated here (zod).
 *
 * @remarks
 * What does not match fails here, loudly, instead of reaching the domain as an untyped value. Keys the chart does not
 * read are dropped. Each schema is typed with the domain's shape, so the compiler holds the two together.
 */
import { z } from 'zod';
import type { RawPaymentsDoc } from '../domain/raw.ts';
import type { AdfNode, RawHistory, RawItem, RawUser, RawWorklog } from './atlassian/raw.ts';
import type { TeamToml } from '../domain/team.ts';

/** A Jira user. */
const USER: z.ZodType<RawUser> = z.object({
  accountId: z.string().optional(),
  displayName: z.string().optional(),
  accountType: z.string().optional(),
});

/** An Atlassian Document Format node, any depth. */
const ADF: z.ZodType<AdfNode> = z.lazy(() =>
  z.object({ type: z.string().optional(), text: z.string().optional(), content: z.array(ADF).optional() }),
);

/** A text that may be null. */
const maybe = z.string().nullable().optional();

/** A whole number that may be null. */
const whole = z.number().int().nullable().optional();

/** The issue fields the chart reads. */
const FIELDS = z
  .object({
    summary: z.string().optional(),
    issuetype: z.object({ name: z.string() }).optional(),
    status: z
      .object({ name: z.string().optional(), statusCategory: z.object({ key: z.string() }).optional() })
      .optional(),
    assignee: USER.nullable().optional(),
    updated: z.string().optional(),
    duedate: maybe,
    parent: z.object({ key: z.string() }).nullable().optional(),
    issuelinks: z
      .array(
        z.object({
          type: z.object({ name: z.string().optional() }).optional(),
          inwardIssue: z.object({ key: z.string() }).optional(),
          outwardIssue: z.object({ key: z.string() }).optional(),
        }),
      )
      .optional(),
    comment: z
      .object({
        comments: z
          .array(z.object({ created: z.string().optional(), body: z.union([ADF, z.string()]).optional() }))
          .optional(),
      })
      .optional(),
    labels: z.array(z.string()).optional(),
    created: z.string().optional(),
    resolutiondate: maybe,
    timeoriginalestimate: whole,
    timespent: whole,
  })
  .catchall(z.unknown());

/**
 * A change with its `toString` read as its own key only.
 *
 * @remarks
 * Jira names a field `toString`; an object without it would otherwise lend the validator the function every object
 * inherits, so a change that sends none gets an explicit `undefined`.
 */
function ownToString(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Object.hasOwn(value, 'toString')) return value;
  return { ...value, toString: undefined };
}

/** One entry of an item's history. */
const HISTORY: z.ZodType<RawHistory> = z.object({
  created: z.string().optional(),
  author: USER.optional(),
  items: z
    .array(
      z.preprocess(
        ownToString,
        z.object({
          field: z.string().optional(),
          fieldId: z.string().optional(),
          from: maybe,
          to: maybe,
          fromString: maybe,
          toString: maybe,
        }),
      ),
    )
    .optional(),
});

/** A count Jira may leave out. */
const COUNT = z.number().int().optional();

/** Whether a page is the last, when Jira says. */
const LAST = z.boolean().optional();

/** A worklog. */
const WORKLOG: z.ZodType<RawWorklog> = z.object({
  author: USER.optional(),
  started: z.string().optional(),
  timeSpentSeconds: COUNT,
});

/**
 * The key of a Jira task: its project's key, of capital letters, digits and underscores after a first letter, and its
 * number.
 *
 * @remarks
 * Those are the keys Jira supports (Atlassian's «Changing the project key format», read 2026-12-25). A kept task's file
 * is named by its key, so nothing else is taken for one.
 */
const TASK_KEY = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/u);

/** A Jira item with its history and worklogs. */
export const ITEM: z.ZodType<RawItem> = z.object({
  key: TASK_KEY,
  fields: FIELDS.optional(),
  changelog: z.object({ histories: z.array(HISTORY).optional(), total: COUNT }).optional(),
  worklogs: z.array(WORKLOG).optional(),
});

/** A page of Jira's search: keys and their «updated» stamps. */
export const SEARCH_PAGE = z.object({
  issues: z
    .array(z.object({ key: TASK_KEY, fields: z.object({ updated: z.string().optional() }).catchall(z.unknown()) }))
    .optional(),
  nextPageToken: z.string().nullable().optional(),
  isLast: LAST,
});

/** The account a request is signed in as. */
export const ACCOUNT = z.object({ accountId: z.string(), displayName: z.string().optional() });

/** A project of the site. */
const SITE_PROJECT = z.object({ id: z.string(), key: z.string(), name: z.string() });

/** A page of the site's projects. */
export const PROJECTS_PAGE = z.object({ values: z.array(SITE_PROJECT).optional(), isLast: LAST, total: COUNT });

/** What kind of value a field holds. */
const FIELD_KIND = z.object({ type: z.string().optional() });

/** A field of the site, a standard one or one of its own. */
const SITE_FIELD = z.object({ id: z.string(), name: z.string().optional(), schema: FIELD_KIND.optional() });

/** The fields the site lists. */
export const SITE_FIELDS = z.array(SITE_FIELD);

/** A page of an item's change history. */
export const CHANGELOG_PAGE = z.object({ values: z.array(HISTORY).optional(), isLast: LAST, total: COUNT });

/** A page of an item's worklogs. */
export const WORKLOG_PAGE = z.object({ worklogs: z.array(WORKLOG).optional(), total: COUNT });

/** A number that may be null. */
const amount = z.number().nullable().optional();

/** The PM's payments file; a payment's invoice task is `invoice_task`, or `jira_invoice` in files written before. */
export const PAYMENTS: z.ZodType<RawPaymentsDoc> = z.object({
  settings: z
    .object({
      rates_to_usd: z.record(z.string(), z.number()).optional(),
      paid_when_received_share: z.number().optional(),
    })
    .optional(),
  payments: z
    .array(
      z
        .object({
          id: z.string(),
          client: maybe,
          project: maybe,
          what: maybe,
          trigger: maybe,
          milestone_epic: maybe,
          invoice_task: maybe,
          jira_invoice: maybe,
          terms_days: whole,
          amount,
          currency: maybe,
          due_by_contract: maybe,
          plan_status: maybe,
          invoices: z
            .array(
              z.object({
                no: maybe,
                date: maybe,
                period: maybe,
                amount,
                currency: maybe,
                amount_usd: amount,
                status: maybe,
                received_usd: amount,
                paid_on: maybe,
              }),
            )
            .optional(),
        })
        .transform(({ jira_invoice: older, invoice_task: task, ...rest }) => ({
          ...rest,
          invoice_task: task ?? older,
        })),
    )
    .optional(),
});

/**
 * A `[[person]]` of the team file: their account in the task source is `account`, or `jira` in files written before.
 */
const PERSON = z
  .object({
    name: z.string(),
    account: z.string().optional(),
    jira: z.string().optional(),
    week_hours: z.number().int().optional(),
    aliases: z.array(z.string()).optional(),
    email: z.string().optional(),
    away: z.array(z.string()).optional(),
  })
  .transform(({ jira, account, ...rest }, ctx) => {
    const id = account ?? jira;
    if (id !== undefined) return { ...rest, account: id };
    ctx.addIssue({ code: 'custom', message: `${rest.name} has no account: give their id in the task source` });
    return z.NEVER;
  });

/** The team file. */
export const TEAM: z.ZodType<TeamToml> = z.object({
  timezone: z.string().optional(),
  not_checked: z.array(z.string()).optional(),
  person: z.array(PERSON).optional(),
});

/** JSON text, parsed and checked against a schema; throws a SyntaxError or zod's error when it is not one. */
export function parsed<T>(schema: z.ZodType<T>, text: string): T {
  const value: unknown = JSON.parse(text);
  return schema.parse(value);
}
