// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends in a request body, validated strictly at the boundary.
 */
import { randomUUID } from 'node:crypto';
import { ACCESS_AREAS, type CostChange, type GanttCost, type Settings, type WorkspaceMember } from '@vikha/domain';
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
export const SOURCE = z.enum(['nbu', 'manual']);

/** The version of a record a save was opened on: the length of its history then. */
export const SEEN = z.number().int().min(0);

/** Who, why and what: the fields every change has besides its action. */
export const CHANGE = { by: z.string(), comment: z.string(), summary: z.string() };

/** A change's fields: one of these actions, who, why and what. */
type ChangeFields<A extends string> = typeof CHANGE & { readonly action: z.ZodEnum<{ [Action in A]: Action }> };

/** A change by one of these actions, with who, why and what. */
export function changeBy<A extends string>(actions: readonly A[]): z.ZodObject<ChangeFields<A>> {
  return z.object({ action: z.enum(actions), ...CHANGE });
}

/** A change to a procurement. */
const COST_CHANGE = changeBy(['cost.add', 'cost.edit', 'cost.delete', 'cost.restore']);

/** A settings save: the document and the version the page read (null when there was none). */
const SETTINGS_SAVE = z
  .object({ settings: z.record(z.string(), z.json()), version: z.number().int().min(1).nullable() })
  .strict();

/** A procurement as the window sends it. */
export const COST: z.ZodType<GanttCost> = z.object({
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
  log: z.array(
    COST_CHANGE.extend({ at: z.string(), agent: z.string().exactOptional(), closed: z.literal(true).exactOptional() }),
  ),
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
export function read<T>(schema: z.ZodType<T>, text: string): T {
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

/** The areas and projects changed by hand over a role. */
export const ACCESS_GIVEN = z
  .object({
    areas: z.partialRecord(z.enum(ACCESS_AREAS), z.enum(['none', 'view', 'edit'])).optional(),
    projects: z.union([z.literal('all'), z.array(z.string().min(1).max(200)).max(500)]).optional(),
  })
  .strict();

/** A person's access as the page sends it: their role, the areas and projects changed by hand, their state. */
const MEMBER_SAVE = z
  .object({
    member: z
      .object({
        email: z.email().max(320),
        person: z.string().min(1).max(200).nullable(),
        role: z.enum(['owner', 'manager', 'member', 'finance', 'client']),
        access: ACCESS_GIVEN,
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

/** A name a copy on its own machine is entered by, trimmed. */
const NAME = z.string().trim().min(1).max(200);

/** The name typed, trimmed, as one a copy is entered by; null when it is none. */
export function nameAsTyped(typed: string | undefined): string | null {
  return NAME.safeParse(typed).data ?? null;
}

/** Who enters a copy on its own machine: the name they type. */
const WHO = z
  .object({ name: NAME })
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

/** The settings of a save, for the store to validate, and the version the page read. */
export function settingsSave(text: string): { readonly settings: Settings; readonly seen: number | null } {
  const { settings, version } = read(SETTINGS_SAVE, text);
  return { settings, seen: version };
}

/** The procurement and the change of a procurement's save. */
export function costSave(text: string): readonly [GanttCost, CostChange] {
  const sent = read(COST_SAVE, text);
  return [sent.cost, sent.change];
}

/** What zod found wrong, a line each, without the sign it draws before one. */
function found(error: z.ZodError): string {
  return z.prettifyError(error).replaceAll(/^✖ /gmu, '');
}

/** An error's message as one readable, scrubbed line (its type's name when it has none). */
export function firstLine(error: unknown): string {
  const text = error instanceof z.ZodError ? found(error) : error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : 'Error';
  return scrub(text.split('\n').find((line) => line !== '') ?? name);
}

/** What was found wrong in a body, in two lines at most. */
export function invalid(what: string, error: unknown): string {
  const lines = error instanceof z.ZodError ? found(error).split('\n') : [firstLine(error)];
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

/** A turn of the switch of the night updates. */
const NIGHT = z.strictObject({ on: z.boolean() });

/** Whether a person turned the night updates on: `{"on": true | false}`. */
export function nightTurn(text: string): boolean {
  return read(NIGHT, text).on;
}
