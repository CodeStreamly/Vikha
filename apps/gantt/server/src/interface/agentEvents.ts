// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan's events over MCP (its Events extension): an agent subscribes to a kind of change and is told of
 * each one once, by poll or by push, instead of reading the plan again and again.
 *
 * @remarks
 * Every kind is a `check` event: the SDK asks the use case what happened since the subscription's cursor, which is
 * the follower's mark ({@link EventsMark}) in base64url, so a cursor survives a restart and nothing is stored. One
 * extension serves the whole process: poll leases and push streams live in it while each request gets a fresh server.
 * Push runs inside the request that opened the stream. A webhook is not offered: it would make the copy call an
 * address a client names. A cursor the copy did not give starts the follower from now, told as a gap (`truncated`).
 * A subscription is keyed by the principal of the credential the route verified; one that arrives without it is
 * refused. A subscription is to one workspace, named as a tool's call names it (`agentPlaces.ts`): a client in one may
 * leave it out. Every check reads the credential again with the person behind it (`agentReach.ts`): its events are those
 * of that workspace that the person may see now, and a revoked grant, an expired token, a replaced key or a person no longer in the workspace
 * ends a push stream at its next check with the SDK's `forbidden`, and a poll lease at its next poll.
 * The SDK marks the extension experimental: its API may change in a minor release.
 */
import {
  EventsError,
  EventsExtension,
  type CheckContext,
  type EventContext,
  type EventResult,
} from '@modelcontextprotocol/server/ext/events';
import { z } from 'zod';
import type { EventsMark } from '../domain/eventsMark.ts';
import type { PlanEventName } from '../domain/planEvents.ts';
import { MEANT, meantBy, whyNowhere } from './agentPlaces.ts';
import { askerOf, openedBy, principalIn, type OpenedWorkspace } from './agentReach.ts';
import type { ServedWorkspaces } from './services.ts';

/** Why a stream or a lease whose credential no longer holds is ended. */
const ENDED =
  'This client may no longer follow the plan: its grant was revoked, its token expired, or the person who allowed it left';

/** A mark as a cursor carries it. */
const MARK = z.object({ day: z.iso.date(), heard: z.array(z.string()) });

/** A text or nothing. */
const TEXT = z.string().nullable();

/** What a milestone's event tells. */
const MILESTONE = { milestone: z.string(), title: z.string(), project: TEXT };

/** What a payment's event tells. */
const PAYMENT = { payment: z.string(), title: z.string(), project: z.string(), currency: z.string() };

/** Each kind of event: what it tells an agent, and what it carries. */
const EVENTS: readonly { name: PlanEventName; description: string; payload: z.ZodObject }[] = [
  {
    name: 'milestone.moved',
    description: 'A milestone’s due day moved: from and to, by whom, as its task’s history records it.',
    payload: z.object({ ...MILESTONE, from: TEXT, to: TEXT, by: TEXT }),
  },
  {
    name: 'milestone.late',
    description: 'A milestone not done passed its due day; told on the first day it is late.',
    payload: z.object({ ...MILESTONE, due: z.iso.date() }),
  },
  {
    name: 'payment.received',
    description: 'Money was recorded as received on a payment, on the page or by an agent. Needs the money right.',
    payload: z.object({ ...PAYMENT, summary: z.string(), comment: z.string(), by: z.string() }),
  },
  {
    name: 'payment.due',
    description:
      'A payment reached the day it is expected, as the page shows it, with money still owed on it: its first ' +
      'invoice’s day plus its terms (basis invoice), else its milestone’s due day, or the day it closed, plus its ' +
      'terms (forecast); a prepayment or one of no milestone on its day by contract (contract). Needs the money right.',
    payload: z.object({
      ...PAYMENT,
      ...{ due: z.iso.date(), basis: z.enum(['contract', 'invoice', 'forecast']), byContract: z.iso.date().nullable() },
      ...{ amount: z.number(), owed: z.number() },
    }),
  },
  {
    name: 'procurement.added',
    description: 'A procurement (a tool, a contractor, a fee) was added. Needs the money right.',
    payload: z.object({
      ...{ procurement: TEXT, kind: z.string(), title: z.string(), vendor: z.string(), project: TEXT },
      ...{ amount: z.number(), currency: z.string(), billing: z.string() },
      ...{ summary: z.string(), comment: z.string(), by: z.string() },
    }),
  },
  {
    name: 'person.over_capacity',
    description:
      'A person’s hours in a week, from this one to the horizon Settings sets, are over the share of their norm ' +
      'Settings allows, as the page’s load shows it: whole hours against the whole norm, told once for each person ' +
      'and week (week is its Monday). Needs the load right.',
    payload: z.object({
      ...{ person: z.string(), name: z.string(), week: z.iso.date() },
      ...{ hours: z.number(), norm: z.number() },
    }),
  },
];

/** The mark a cursor carries (its day, then each id heard, a line each); none when this copy did not give it. */
function markIn(cursor: string): EventsMark | undefined {
  const [day, ...heard] = Buffer.from(cursor, 'base64url').toString('utf8').split('\n');
  return MARK.safeParse({ day, heard }).data;
}

/** The cursor that carries a mark. */
function cursorOf(mark: EventsMark): string {
  return Buffer.from([mark.day, ...mark.heard].join('\n'), 'utf8').toString('base64url');
}

/** Only a client the route verified follows the plan: a subscription that reaches here without one is refused. */
function verifiedOnly(ctx: EventContext): void {
  if (ctx.principal === null) throw new EventsError('forbidden', 'The plan’s events are followed by a verified client');
}

/** Where a subscription follows the plan now: the workspace it names, or the only one the client works in. */
async function followedBy(
  served: ServedWorkspaces,
  principal: string | null,
  workspace: string | undefined,
): Promise<OpenedWorkspace> {
  const opened = await openedBy(served, principal);
  if (opened.length === 0) throw new EventsError('forbidden', ENDED);
  const place = meantBy(opened, workspace);
  if (place === null) throw new EventsError('forbidden', whyNowhere(opened, workspace));
  return place;
}

/** What happened of this kind in the workspace since the cursor, as the SDK hands it on. */
async function checked(
  opened: OpenedWorkspace,
  name: PlanEventName,
  at: [CheckContext, string | null],
): Promise<EventResult> {
  const [ctx, cursor] = at;
  const read = cursor === null ? null : markIn(cursor);
  const ask = { ...askerOf(opened.reach), most: ctx.maxEvents };
  const page = await opened.services.planEvents.since(name, read ?? null, ask);
  return {
    events: page.events.map((event) => ({ eventId: event.id, timestamp: event.at, data: { ...event.data } })),
    cursor: cursorOf(page.mark),
    hasMore: page.hasMore,
    truncated: read === undefined,
  };
}

/**
 * The plan's events, offered to every server of the process: by poll and by push, each subscription keyed by the
 * credential that holds it; what the SDK cannot answer with (an event it drops) goes to `onerror`.
 */
export function planEventsExtension(served: ServedWorkspaces, onerror: (error: Error) => void): EventsExtension {
  const events = new EventsExtension({ getPrincipal: (ctx) => principalIn(ctx.http?.authInfo), onerror });
  for (const { name, description, payload } of EVENTS) {
    events.registerEvent(name, {
      description,
      inputSchema: MEANT,
      payloadSchema: payload,
      onSubscribe: verifiedOnly,
      check: async (ctx, { workspace }, cursor) =>
        checked(await followedBy(served, ctx.principal, workspace), name, [ctx, cursor]),
    });
  }
  return events;
}
