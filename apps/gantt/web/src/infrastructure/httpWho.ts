// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's entering by name (`POST /api/who`, `apps/gantt/server/src/interface/who.ts`) as the page's
 * WhoSource.
 *
 * @remarks
 * It answers 200 with the person entered, 400 or 403 with the reason the name is refused, and 404 off the copy's own
 * machine.
 */
import { EntryRefusedError, type WhoSource } from '../application/who.ts';
import { answered, fieldOf, jsonRequest } from './serverAnswer.ts';
import type { Fetch } from './serverAnswer.ts';

/** The statuses of a name refused: not a name or too long; one that opens nothing at this address. */
const REFUSED: readonly number[] = [400, 403];

/** The answer to an entering: the person entered, or the server's reason. */
interface Entered {
  error?: string;
  person: unknown;
}

/** Whether the answer names the person entered. */
function isEntered(answer: Partial<Entered>): answer is Entered {
  return typeof answer.person === 'object' && answer.person !== null;
}

/** POST enters under the name. */
export function httpWho(fetchFn: Fetch<'POST'>): WhoSource {
  return {
    enter: async (name, signal) => {
      const reply = await fetchFn('/api/who', { ...jsonRequest('POST', { name }), signal });
      if (REFUSED.includes(reply.status)) {
        const reason = fieldOf(await reply.json(), 'error');
        throw new EntryRefusedError(typeof reason === 'string' ? reason : `HTTP ${String(reply.status)}`);
      }
      await answered(reply, isEntered);
    },
  };
}
