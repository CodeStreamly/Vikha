// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The exported file as it is read, field by field: the one definition both an export and an import go through.
 *
 * @remarks
 * A key not named here is dropped, so a field added to a plan's record stays out of the file until it is added here
 * with its rule for who sees it (`domain/seen.ts`).
 *
 * @security one who exports - a field nobody decided on reaches no file
 */
import {
  CONTRACT_KINDS,
  projectsIn,
  TIME_OFF_ACTIONS,
  TIME_OFF_KINDS,
  TIME_OFF_LINE_KINDS,
  TIME_OFF_STATES,
  WORK_LEVELS,
  WORK_MEANINGS,
  type WorkspaceExport,
} from '@vikha/domain';
import { z } from 'zod';
import {
  AI,
  AUTOMATIONS,
  HOLIDAYS,
  TASK_STATUSES,
  TRACKER_FIELDS,
  TRACKER_PROJECTS,
  TRACKER_STATUSES,
} from '../common/workspaceSettings.ts';
import { COST, read } from './bodies.ts';
import { RECEIPT } from './paymentBodies.ts';

/** A text that is always there. */
const SAID = z.string();

/** Texts, none of them too. */
const TEXTS = z.array(SAID);

/** A text that may be absent, as null. */
const TEXT = SAID.nullable();

/** A number that may be absent, as null. */
const NUMBER = z.number().nullable();

/** The fields every line of a history has besides its action. */
const LINE = { at: SAID, by: SAID, summary: SAID, comment: SAID };

/** The agreement on a card, only when the person exporting is sent it. */
const AGREEMENT = {
  contract: z.enum(CONTRACT_KINDS).exactOptional(),
  terms: SAID.exactOptional(),
  ...{ contractFrom: TEXT.exactOptional(), contractTo: TEXT.exactOptional() },
};

/** A person's card. */
const CARD = z.object({
  ...{ role: SAID, email: SAID, chat: SAID, tz: SAID },
  ...AGREEMENT,
  log: z.array(z.object({ ...LINE, action: z.literal('person.edit'), money: z.literal(false).exactOptional() })),
});

/** A person of the plan. */
const PERSON = z.object({
  ...{ id: SAID, name: SAID, short: SAID, norm: z.number(), email: TEXT },
  card: CARD.exactOptional(),
  weeks: z.array(z.object({ from: SAID, hours: z.array(z.number()) })).exactOptional(),
  countries: z.array(z.object({ from: SAID, country: TEXT })).exactOptional(),
  leave: z.object({ days: z.number() }).nullable().exactOptional(),
});

/** A line of a time off's history, with what the team's calendar did when it was the calendar's. */
const AWAY_LINE = z.object({
  ...LINE,
  action: z.enum(TIME_OFF_ACTIONS),
  kind: z.enum(TIME_OFF_LINE_KINDS).exactOptional(),
});

/** Days away; those kept in Vikha with where they stand, why and their history. */
const AWAY = z.object({
  ...{ person: SAID, from: SAID, to: SAID, note: SAID, hours: NUMBER },
  id: SAID.exactOptional(),
  kind: z.enum(TIME_OFF_KINDS).exactOptional(),
  state: z.enum(TIME_OFF_STATES).exactOptional(),
  reason: SAID.exactOptional(),
  asked: SAID.exactOptional(),
  by: TEXT.exactOptional(),
  source: z.literal('calendar').nullable().exactOptional(),
  log: z.array(AWAY_LINE).exactOptional(),
});

/** A project and what it is called; one kept in Vikha alone says so, with its days. */
const PROJECT = z.object({
  id: SAID,
  name: SAID,
  priority: z.number(),
  team: TEXTS,
  code: TEXT,
  formerNames: z.array(z.object({ name: SAID, until: TEXT })),
  own: z.literal(true).exactOptional(),
  start: SAID.exactOptional(),
  deadline: TEXT.exactOptional(),
});

/** A change of a task's day. */
const DATE_CHANGE = z.object({ field: z.enum(['start', 'due']), from: TEXT, to: TEXT, by: TEXT, at: TEXT });

/** A task. */
const ITEM = z.object({
  key: SAID,
  type: z.enum(['epic', 'story', 'task', 'bug', 'subtask']),
  title: SAID,
  ...{ project: TEXT, parent: TEXT, epic: TEXT, start: TEXT, due: TEXT },
  status: z.enum(TASK_STATUSES),
  cat: z.enum(['todo', 'progress', 'done']),
  ...{ assignee: TEXT, estimate: NUMBER, spent: NUMBER },
  blocks: TEXTS,
  blockedBy: TEXTS.exactOptional(),
  ...{ created: TEXT, closed: TEXT },
  history: z.array(DATE_CHANGE),
  labels: TEXTS,
  loe: z.boolean().exactOptional(),
  invoice: z.boolean().exactOptional(),
  blockedSince: SAID.exactOptional(),
  blockedNote: SAID.exactOptional(),
});

/** Hours logged on a task. */
const WORKLOG = z.object({ person: SAID, date: SAID, hours: z.number(), key: SAID });

/** The statuses and types of the tasks. */
const WORK = z.object({
  statuses: z.array(z.object({ id: SAID, name: TEXT, means: z.enum(WORK_MEANINGS) })),
  types: z.array(z.object({ id: SAID, name: TEXT, level: z.enum(WORK_LEVELS), statuses: TEXTS.nullable() })),
});

/** What every payment is of, on the chart or off it. */
const OWED = {
  title: SAID,
  amount: z.number(),
  currency: SAID,
  dueByContract: TEXT,
};

/** The terms of a payment on the chart. */
const TERMS = { ...OWED, project: SAID, termsDays: z.number() };

/** Every action of a payment's history. */
const PAYMENT_ACTION = z.enum([
  ...(['receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore'] as const),
  ...(['payment.edit', 'payment.assign', 'payment.restore'] as const),
  ...(['payment.notCome', 'payment.unsaid'] as const),
]);

/** A receipt as a line of the history keeps it, or none. */
const LOGGED_RECEIPT = RECEIPT.and(z.object({ currency: SAID })).nullable();

/** A payment's history. */
const PAYMENT_LOG = z.array(
  z.object({
    ...LINE,
    action: PAYMENT_ACTION,
    before: z.object({ ...TERMS, step: z.number() }).exactOptional(),
    receipt: z.object({ before: LOGGED_RECEIPT, after: LOGGED_RECEIPT }).exactOptional(),
  }),
);

/** A payment of the plan. */
const PAYMENT = z.object({
  id: SAID,
  ...TERMS,
  ...{ epic: TEXT, task: TEXT },
  invoices: z.array(z.object({ id: SAID, number: TEXT, date: SAID, amount: z.number() })),
  received: z.array(RECEIPT),
  trigger: z.enum(['before', 'after']).exactOptional(),
  log: PAYMENT_LOG.exactOptional(),
});

/** A payment the chart cannot place. */
const UNPLACED = z.object({
  id: SAID,
  ...OWED,
  project: SAID.exactOptional(),
  label: SAID,
  received: z.array(RECEIPT),
  reason: z.enum(['noProject', 'noDate']),
  log: PAYMENT_LOG.exactOptional(),
});

/** The money. */
const MONEY = z.object({
  finance: z.object({ reporting: SAID, rates: z.record(SAID, z.number()), paidShare: z.number() }).nullable(),
  payments: z.array(PAYMENT),
  unplaced: z.array(UNPLACED),
  costs: z.array(COST),
});

/** The settings that carry over; a file written before `projects` names one project, as `project`. */
const SETTINGS = z.object({
  tracker: z
    .object({
      ...{ site: SAID, project: SAID, prioritiesPage: SAID },
      projects: TRACKER_PROJECTS.optional(),
      fields: TRACKER_FIELDS.nullable(),
      statuses: TRACKER_STATUSES.nullable(),
    })
    .transform((tracker) => ({ ...tracker, projects: tracker.projects ?? projectsIn(tracker.project) })),
  ai: AI.strip().nullable(),
  automations: z.array(AUTOMATIONS.element.strip()),
  holidays: HOLIDAYS.extend({ own: z.array(HOLIDAYS.shape.own.element.strip()) }).strip(),
});

/** The file. */
const EXPORT: z.ZodType<WorkspaceExport> = z.object({
  format: z.literal('vikha-export'),
  version: z.literal(1),
  ...{ madeBy: SAID, madeAt: SAID, project: TEXT },
  workspace: z.object({ name: SAID, timezone: SAID }),
  plan: z.object({
    ...{ asOf: SAID, taskUrlBase: SAID },
    people: z.array(PERSON),
    timeOff: z.array(AWAY),
    projects: z.array(PROJECT),
    items: z.array(ITEM),
    worklogs: z.array(WORKLOG),
    work: WORK.exactOptional(),
  }),
  money: MONEY.nullable(),
  settings: SETTINGS.nullable(),
});

/** The file read from its text, only the fields named here in it; zod's error or a SyntaxError when it is not one. */
export function exportRead(text: string): WorkspaceExport {
  return read(EXPORT, text);
}
