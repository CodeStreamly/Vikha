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
 * leave it out, and its cursor, which carries the workspace, goes on in that one alone. Every check reads the credential again with the person behind it (`agentReach.ts`): its events are those
 * of that workspace that the person may see now, and a revoked grant, an expired token, a replaced key or a person no longer in the workspace
 * ends a push stream at its next check with the SDK's `forbidden`, and a poll lease at its next poll.
 * The SDK marks the extension experimental: its API may change in a minor release.
 */
import {
  EventsError,
  EventsExtension,
  type EventContext,
  type EventResult,
} from '@modelcontextprotocol/server/ext/events';
import { z } from 'zod';
import type { Asker } from '../application/author.ts';
import type { EventsAsk } from '../application/planEvents.ts';
import type { EventsMark } from '../domain/eventsMark.ts';
import type { PlanEventName } from '../domain/planEvents.ts';
import { MEANT, meantBy, whyNowhere, worksIn } from './agentPlaces.ts';
import { askerOf, isWithin, openedBy, principalIn, type OpenedWorkspace } from './agentReach.ts';
import type { ServedWorkspaces } from './services.ts';

/** Why a stream or a lease whose credential no longer holds is ended. */
const ENDED =
  'This client may no longer follow the plan: its grant was revoked, its token expired, or the person who allowed it left';

/** Why a subscription goes on in no other workspace than the one it was made in. */
const LEFT = 'This client does not work any more in the workspace this subscription follows: subscribe anew.';

/** A mark as a cursor carries it. */
const MARK = z.object({ day: z.iso.date(), heard: z.array(z.string()) });

/** A text or nothing. */
const TEXT = z.string().nullable();

/** What a line of a history tells: what was done, why, for whom, and the agent that did it; no agent when a person did. */
const SAID = { summary: z.string(), comment: z.string(), by: z.string(), agent: z.string().exactOptional() };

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
    payload: z.object({ ...PAYMENT, ...SAID }),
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
    description:
      'A procurement (a tool, a contractor, a fee) or another cost of the company (an overhead) was added. Needs the ' +
      'money right.',
    payload: z.object({
      ...{ procurement: TEXT, kind: z.string(), title: z.string(), vendor: z.string(), project: TEXT },
      ...{ amount: z.number(), currency: z.string(), billing: z.string() },
      ...SAID,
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

/** What a cursor carries: a mark, and the workspace it was made in; none is told in one from before it was kept. */
interface Followed {
  readonly mark: EventsMark;
  readonly workspace: string | undefined;
}

/** What a cursor carries (its day and its workspace, then each id heard, a line each); null when this copy gave none. */
function followedIn(cursor: string | null): Followed | null {
  if (cursor === null) return null;
  const [first, ...heard] = Buffer.from(cursor, 'base64url').toString('utf8').split('\n');
  const [day, workspace] = String(first).split(' ');
  const mark = MARK.safeParse({ day, heard }).data;
  return mark === undefined ? null : { mark, workspace };
}

/** The cursor that carries a mark made in this workspace. */
function cursorOf(mark: EventsMark, workspace: string | undefined): string {
  const first = [mark.day, workspace].join(' ');
  return Buffer.from([first, ...mark.heard].join('\n'), 'utf8').toString('base64url');
}

/** Only a client the route verified follows the plan: a subscription that reaches here without one is refused. */
function verifiedOnly(ctx: EventContext): void {
  if (ctx.principal === null) throw new EventsError('forbidden', 'The plan’s events are followed by a verified client');
}

/** A workspace's id; none once the copy holds it no more. */
function idOf({ services }: OpenedWorkspace): string | undefined {
  return services.workspace.held()?.id;
}

/** The workspace a subscription means: the one it names, else the one its cursor was made in, else the only one. */
function meantIn(
  opened: readonly OpenedWorkspace[],
  named: string | undefined,
  from: string | undefined,
): OpenedWorkspace | null {
  if (named !== undefined || from === undefined) return meantBy(opened, named);
  return opened.find((one) => idOf(one) === from) ?? null;
}

/** Where a subscription follows the plan now, by the workspace it names and the one its cursor was made in. */
async function followedBy(
  served: ServedWorkspaces,
  principal: string | null,
  [named, from]: readonly [string | undefined, string | undefined],
): Promise<OpenedWorkspace> {
  const opened = (await openedBy(served, principal)).filter((one) => isWithin(principal, one));
  if (opened.length === 0) throw new EventsError('forbidden', ENDED);
  const place = meantIn(opened, named, from);
  if (place !== null) return place;
  const isLeft = named === undefined && from !== undefined;
  throw new EventsError('forbidden', isLeft ? `${LEFT} ${worksIn(opened)}` : whyNowhere(opened, named));
}

/**
 * What happened of this kind in the workspace since the mark, as the SDK hands it on.
 *
 * @remarks
 * With no mark it begins now: a gap, which the SDK tells only a client that came with a cursor.
 */
async function checked(
  opened: OpenedWorkspace,
  name: PlanEventName,
  { mark, ...asking }: Pick<EventsAsk, 'most' | 'again'> & { readonly mark: EventsMark | null },
): Promise<EventResult> {
  const page = await opened.services.planEvents.since(name, mark, { ...askerOf(opened.reach), ...asking });
  return {
    events: page.events.map((event) => ({ eventId: event.id, timestamp: event.at, data: { ...event.data } })),
    cursor: cursorOf(page.mark, idOf(opened)),
    hasMore: page.hasMore,
    truncated: mark === null,
  };
}

/**
 * How long a push stream waits between two looks at what happened, in milliseconds.
 *
 * @perf Each look reads the credential, the person behind it and the number of the last change from the database; the
 * SDK's own five seconds made one agent left connected read as much in a month as a team at work.
 */
const LOOK_EVERY_MS = 30_000;

/**
 * The plan's events, offered to every server of the process: by poll and by push, each subscription keyed by the
 * credential that holds it; what the SDK cannot answer with (an event it drops) goes to `onerror`.
 */
export function planEventsExtension(served: ServedWorkspaces, onerror: (error: Error) => void): EventsExtension {
  const events = new EventsExtension({
    ...{ getPrincipal: (ctx) => principalIn(ctx.http?.authInfo), onerror },
    checkIntervalMs: LOOK_EVERY_MS,
  });
  for (const { name, description, payload } of EVENTS) {
    events.registerEvent(name, {
      description,
      inputSchema: MEANT,
      payloadSchema: payload,
      onSubscribe: verifiedOnly,
      check: async (ctx, { workspace }, cursor) => {
        const from = followedIn(cursor);
        const opened = await followedBy(served, ctx.principal, [workspace, from?.workspace]);
        const again = async (): Promise<Asker> =>
          askerOf((await followedBy(served, ctx.principal, [undefined, idOf(opened)])).reach);
        return checked(opened, name, { most: ctx.maxEvents, mark: from?.mark ?? null, again });
      },
    });
  }
  return events;
}
