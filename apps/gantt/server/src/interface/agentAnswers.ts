// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What every agent tool shares: who calls, the hints a tool carries, and how a tool answers (a value, a readable
 * refusal, or a line that holds no detail).
 *
 * @remarks
 * A refusal the page would show (nothing there, a rule broken) comes back as a tool error with its readable message;
 * anything else is reported and answered with a line that holds no detail.
 */
import { OutOfReachError } from '../domain/seen.ts';
import { NoLongerInError, type ReadingAsker } from '../application/author.ts';
import type { AskedThrough } from '../application/fileLinkPorts.ts';
import { NotFoundError } from '../application/money.ts';
import { NotConnectedError } from '../application/ports.ts';
import { ConflictError } from '../domain/conflict.ts';
import { DecisionRefusedError } from '../domain/deciding.ts';
import { NamingRefusedError } from '../domain/naming.ts';
import { isMet, LackingRightError, type Need } from '../domain/needs.ts';
import { RefusedError } from '../domain/recording.ts';
import { NotTheirsError } from '../domain/taskRights.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { askerOf, READ_ONLY, type Reach } from './agentReach.ts';
import { toldAs, UNEXPECTED } from './answering.ts';
import type { Services } from './services.ts';

/** A tool's answer. */
export interface Answer {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

/** The value as the tool's JSON text. */
function shown(value: unknown): Answer {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}

/** This sentence as the tool's text: an answer that is no error, for a person or an agent to read. */
export function told(text: string): Answer {
  return { content: [{ type: 'text', text }] };
}

/** A tool error with this readable message. */
export function refusal(message: string): Answer {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/** The refusals the page would show, answered to an agent with their message. */
const READABLE = [
  ...[RefusedError, ConflictError, NotOwnerError],
  ...[OutOfReachError, NoLongerInError, DecisionRefusedError, NotTheirsError, NamingRefusedError, NotConnectedError],
];

/**
 * What an agent is told of this error; null for one the page would not show either.
 *
 * @security a record that is not there and one that may not be seen are told in the same words
 */
function readable(error: unknown): string | null {
  if (error instanceof NotFoundError) return `Nothing called «${error.message}» is there, or it may not be seen`;
  if (error instanceof LackingRightError) return beyondPerson(error.does);
  return error instanceof Error && READABLE.some((kind) => error instanceof kind) ? error.message : null;
}

/** Run the use case and show what it gives; an error of it is answered as {@link settled} answers one. */
export function answered(services: Services, work: () => Promise<unknown>): Promise<Answer> {
  return settled(services, async () => shown(await work()));
}

/** Run what makes the tool's answer; a refusal the page would show is a tool error with its message, the rest is reported. */
export async function settled<T>(services: Services, work: () => Promise<T>): Promise<T | Answer> {
  try {
    return await work();
  } catch (error: unknown) {
    const said = readable(error);
    if (said !== null) return refusal(said);
    services.reporter.report(error, { source: 'mcp' });
    return refusal(toldAs({ error, status: 500, message: UNEXPECTED }).message);
  }
}

/** A tool's hints: whether it only reads, may remove what was there, gives the same on a repeat, reaches outside. */
export interface Hints {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
}

/**
 * Who calls: whether they may record changes, whether they hold the workspace's own key (its owner's), whether what the
 * whole copy shares is reached from the workspace they work in, the copy's MCP entry as they reached it, which the
 * copy's own links are built from, and the rights and person they act with.
 */
export interface Caller extends Reach {
  readonly mayPropose: boolean;
  readonly isOwner: boolean;
  /** On the copy's own machine from any workspace, on a server from the copy's first alone. */
  readonly canReachCopy: boolean;
  /** Whether the person they act for is the copy's owner, asked of the store when a tool changes what the copy shares. */
  readonly ownsCopy: () => Promise<boolean>;
  /** Whether all of the copy's data is theirs to take away, asked of the store too. */
  readonly ownsAll: () => Promise<boolean>;
  /** What a link they are given is kept with, to be judged by when it is opened. */
  readonly through: AskedThrough;
  readonly entry: URL;
  /**
   * Who calls once a wait is over, by what the credential opens then.
   *
   * @throws NoLongerInError when it opens this workspace no more.
   */
  readonly again: () => Promise<Caller>;
}

/** Whom the caller reads for: its person, and who that is once the plan had to be waited for. */
export function readerOf(caller: Caller): ReadingAsker {
  return { ...askerOf(caller), again: async () => askerOf(await caller.again()) };
}

/** What a caller other than the owner is told when it calls a tool only the owner may. */
const OWNERS_ONLY = "Only the workspace's owner may do this: connect with the workspace's agent key";

/** What a caller of another workspace is told on a server when it calls a tool of the copy's updates. */
const FIRSTS_ONLY =
  "The copy's updates belong to its first workspace: this client works in another one of the copy's workspaces";

/**
 * Who may run a tool: any caller for one that reads, one that may propose for one that records, the owner for some;
 * and only one whose person has the right it needs.
 */
interface Allowed {
  readonly hints: Pick<Hints, 'readOnlyHint'>;
  /** Whether a client allowed only to read may call one that records: what it may not, the use case refuses. */
  readonly isForReaders?: boolean;
  /** Only for the workspace's owner: whoever holds its agent key. */
  readonly isOwnersOnly?: boolean;
  /** Only from where the whole copy is reached: it acts on all of it, as the page's updates do. */
  readonly isCopyWide?: boolean;
  /** The right it takes; none for a tool anyone in the workspace may run. */
  readonly need?: Need;
}

/** What a caller is told whose person may not do this: `edit the money`. */
function beyondPerson(does: string): string {
  return `The person who allowed this client may not ${does} of this workspace`;
}

/** Why this caller's person may not do what the tool needs; null when they may, or it needs nothing. */
function beyondReach(need: Need | undefined, { rights }: Caller): string | null {
  return need === undefined || isMet(rights, need) ? null : beyondPerson(need.told);
}

/** Why this caller may not run the tool; null when it may. */
export function refusedFor(allowed: Allowed, caller: Caller): string | null {
  if (!caller.mayPropose && !allowed.hints.readOnlyHint && allowed.isForReaders !== true) return READ_ONLY;
  if (allowed.isOwnersOnly === true && !caller.isOwner) return OWNERS_ONLY;
  if (allowed.isCopyWide === true && !caller.canReachCopy) return FIRSTS_ONLY;
  return beyondReach(allowed.need, caller);
}
