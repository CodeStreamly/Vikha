// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends in a request body, validated strictly at the boundary.
 */
import { randomUUID } from 'node:crypto';
import {
  ACCESS_AREAS,
  type CostChange,
  type GanttCost,
  type GanttReceipt,
  type PaymentChange,
  type WorkspaceMember,
} from '@vikha/domain';
import { z } from 'zod';
import type { AgentRights } from '../domain/access.ts';
import { scrub } from '../application/scrub.ts';

/** The most a body of a save may take. */
export const MAX_BODY = 64 * 1024;

/** The most a page's error report may take. */
export const MAX_REPORT = 16 * 1024;

/** A request id the caller may give. */
const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/u;

/** A rate's source. */
const SOURCE = z.enum(['nbu', 'manual']);

/** A receipt as the page sends it. */
const RECEIPT: z.ZodType<GanttReceipt> = z.object({
  date: z.string(),
  amount: z.number(),
  invoice: z.string().nullable().exactOptional(),
  rate: z.number().nullable().exactOptional(),
  rateSource: SOURCE.exactOptional(),
});

/** Who, why and what: the fields every change has besides its action. */
const CHANGE = { by: z.string(), comment: z.string(), summary: z.string() };

/** A change to a payment's receipts. */
const PAYMENT_CHANGE = z.object({
  action: z.enum(['receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore']),
  ...CHANGE,
});

/** A change to a procurement. */
const COST_CHANGE = z.object({ action: z.enum(['cost.add', 'cost.edit', 'cost.delete', 'cost.restore']), ...CHANGE });

/** A payment's save: its receipts and the change. */
const PAYMENT_SAVE = z.object({
  payment: z.object({ received: z.array(RECEIPT) }),
  seen: z.number().int().min(0),
  change: PAYMENT_CHANGE,
});

/** A settings save: the document and the version the page read (null when there was none). */
const SETTINGS_SAVE = z
  .object({ settings: z.record(z.string(), z.unknown()), version: z.number().int().min(1).nullable() })
  .strict();

/** A procurement as the window sends it. */
const COST: z.ZodType<GanttCost> = z.object({
  id: z.string().nullable(),
  kind: z.enum(['tool', 'contractor', 'other', 'fee']),
  title: z.string(),
  vendor: z.string(),
  project: z.string().nullable(),
  payments: z.array(z.string()).exactOptional(),
  rate: z.number().nullable().exactOptional(),
  rateSource: SOURCE.exactOptional(),
  amount: z.number(),
  currency: z.string(),
  billing: z.enum(['month', 'year', 'once']),
  from: z.string(),
  to: z.string().nullable(),
  seats: z.number().int().nullable(),
  owner: z.string().nullable(),
  note: z.string(),
  log: z.array(COST_CHANGE.extend({ at: z.string() })),
});

/** A procurement's save: the procurement and the change. */
const COST_SAVE = z.object({ cost: COST, change: COST_CHANGE });

/** An error the page caught. */
const PAGE_REPORT = z.object({
  error: z.object({ name: z.string(), message: z.string(), stack: z.string().nullable() }),
  context: z.record(z.string(), z.string()),
});

/** An error the page caught and sent to be reported: its name and message as the page gave them. */
export class PageError extends Error {
  /** The error the page named. */
  constructor(name: string, message: string) {
    super(`${name}: ${message}`);
  }
}

/** JSON text checked against a schema; zod's error or a SyntaxError when it is not one. */
function read<T>(schema: z.ZodType<T>, text: string): T {
  const value: unknown = JSON.parse(text);
  return schema.parse(value);
}

/** The page's report as an error and its context (`source: page`, the request id, the stack when sent). */
type PageReport = readonly [PageError, Record<string, string>];

/** The page's report, or what is wrong with it when it is not one the chart sends. */
export function pageReport(text: string, requestId: string): PageReport | string {
  try {
    const sent = read(PAGE_REPORT, text);
    const stack = sent.error.stack === null || sent.error.stack === '' ? {} : { page_stack: sent.error.stack };
    return [
      new PageError(sent.error.name, sent.error.message),
      { ...sent.context, source: 'page', request_id: requestId, ...stack },
    ];
  } catch (error: unknown) {
    return invalid('report', error);
  }
}

/** The request id the caller sent, when it is a safe one; else a new one. */
export function requestId(sent: string | undefined): string {
  return sent !== undefined && REQUEST_ID.test(sent) ? sent : randomUUID().replaceAll('-', '');
}

/** A change of a connected client's rights. */
const RIGHTS_CHANGE = z.object({ rights: z.enum(['read', 'propose']) }).strict();

/** The rights a connected client is given. */
export function rightsChange(text: string): AgentRights {
  return read(RIGHTS_CHANGE, text).rights;
}

/** A person's access as the page sends it: their role, the areas and projects changed by hand, their state. */
const MEMBER_SAVE = z
  .object({
    member: z
      .object({
        email: z.email().max(320),
        person: z.string().min(1).max(200).nullable(),
        role: z.enum(['owner', 'manager', 'member', 'finance', 'client']),
        access: z
          .object({
            areas: z.partialRecord(z.enum(ACCESS_AREAS), z.enum(['none', 'view', 'edit'])).optional(),
            projects: z.union([z.literal('all'), z.array(z.string().min(1).max(200)).max(500)]).optional(),
          })
          .strict(),
        state: z.enum(['invited', 'active', 'left']),
      })
      .strict(),
    note: z.string().max(2000).default(''),
  })
  .strict();

/** The member's access as set, and why. */
export function memberSave(text: string): readonly [WorkspaceMember, string] {
  const sent = read(MEMBER_SAVE, text);
  return [sent.member, sent.note];
}

/** Who enters a copy on its own machine: the name they type, trimmed. */
const WHO = z
  .object({ name: z.string().trim().min(1).max(200) })
  .strict()
  .transform((sent) => sent.name);

/** The name typed to enter a copy on its own machine, trimmed. */
export function whoEnters(text: string): string {
  return read(WHO, text);
}

/** A tracker match asked: the tracker person's id, or null for nobody. */
const TRACKER_MATCH = z
  .object({ person: z.string().min(1).max(200).nullable() })
  .strict()
  .transform((sent) => sent.person);

/** The tracker person a match asks for; null: nobody. */
export function trackerMatchAsked(text: string): string | null {
  return read(TRACKER_MATCH, text);
}

/** An update asked for: the version to move to. */
const UPDATE = z.object({ version: z.string().min(1).max(64) }).strict();

/** The version an update asks for. */
export function updateVersion(text: string): string {
  return read(UPDATE, text).version;
}

/** The version the payment was opened at (the length of its log then), the receipts and the change of its save. */
export function paymentSave(text: string): readonly [number, GanttReceipt[], PaymentChange] {
  const sent = read(PAYMENT_SAVE, text);
  return [sent.seen, sent.payment.received, sent.change];
}

/** The settings document of a save, as JSON text for the store to validate, and the version the page read. */
export function settingsSave(text: string): readonly [string, number | null] {
  const sent = read(SETTINGS_SAVE, text);
  return [JSON.stringify(sent.settings), sent.version];
}

/** The procurement and the change of a procurement's save. */
export function costSave(text: string): readonly [GanttCost, CostChange] {
  const sent = read(COST_SAVE, text);
  return [sent.cost, sent.change];
}

/** An error's message as one readable, scrubbed line (its type's name when it has none). */
export function firstLine(error: unknown): string {
  const text =
    error instanceof z.ZodError ? z.prettifyError(error) : error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : 'Error';
  return scrub(text.split('\n').find((line) => line !== '') ?? name);
}

/** What was found wrong in a body, in two lines at most. */
export function invalid(what: string, error: unknown): string {
  const lines = error instanceof z.ZodError ? z.prettifyError(error).split('\n') : [firstLine(error)];
  return `not a ${what} the chart sends: ${lines
    .slice(0, 2)
    .map((line) => line.trim())
    .join(' ')}`;
}

/** Whether the error is a body that is not what the chart sends: not JSON, or not the shape. */
export function isMalformed(error: unknown): boolean {
  return error instanceof z.ZodError || error instanceof SyntaxError;
}

/** The channels a person may choose, as a choice of the update channel names them. */
const CHANNEL = z.strictObject({ channel: z.enum(['stable', 'edge']) });

/** The channel a person chose: `{"channel": "stable" | "edge"}`. */
export function updateChannel(text: string): 'stable' | 'edge' {
  return read(CHANNEL, text).channel;
}
