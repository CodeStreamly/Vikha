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
import type { McpServer } from '@modelcontextprotocol/server';
import { NotFoundError } from '../application/money.ts';
import { ConflictError } from '../domain/conflict.ts';
import { RefusedError } from '../domain/recording.ts';
import { NotOwnerError } from '../domain/workspace.ts';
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
const READABLE = [NotFoundError, RefusedError, ConflictError, NotOwnerError];

/** Run the use case; a refusal the page would show is a tool error with its message, the rest is reported. */
export async function answered(services: Services, work: () => Promise<unknown>): Promise<Answer> {
  try {
    return shown(await work());
  } catch (error: unknown) {
    if (error instanceof Error && READABLE.some((kind) => error instanceof kind)) {
      return refusal(error.message);
    }
    services.reporter.report(error, { source: 'mcp' });
    return { content: [{ type: 'text', text: 'Something went wrong on the server' }], isError: true };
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
 * Who calls: whether they may record changes, whether they hold the copy's own key (its owner's), and the copy's MCP
 * entry as they reached it, which the copy's own links are built from.
 */
export interface Caller {
  readonly mayPropose: boolean;
  readonly isOwner: boolean;
  readonly entry: URL;
}

/** Puts one tool on a server, over the services, for this caller. */
export type Registering = (server: McpServer, services: Services, caller: Caller) => void;

/** What a caller other than the owner is told when it calls a tool only the owner may. */
const OWNERS_ONLY = "Only the copy's owner may do this: connect with the copy's agent key";

/** What a client allowed to read only is told when it calls a tool that records. */
const READ_ONLY =
  'This client may only read: the person who connected it can let it propose changes in Settings → Connections';

/** Who may run a tool: any caller for one that reads, one that may propose for one that records, the owner for some. */
interface Allowed {
  readonly hints: Pick<Hints, 'readOnlyHint'>;
  /** Only for the copy's owner: whoever holds the copy's own agent key. */
  readonly isOwnersOnly?: boolean;
}

/** Why this caller may not run the tool; null when it may. */
export function refusedFor(allowed: Allowed, caller: Caller): string | null {
  if (!caller.mayPropose && !allowed.hints.readOnlyHint) return READ_ONLY;
  return allowed.isOwnersOnly === true && !caller.isOwner ? OWNERS_ONLY : null;
}
