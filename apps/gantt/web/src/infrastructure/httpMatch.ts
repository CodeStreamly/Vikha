// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's match (`GET` and `PUT /api/match`, `apps/gantt/server/src/interface/match.ts`) as the page's
 * MatchSource.
 *
 * @remarks
 * The answer is `{"match": {...}}`, null when the copy pulls no tracker. To a read, a 401 or 403 (nobody entered by
 * name: a person signed in another way) reads as nothing to offer. An answer the page cannot read is refused whole; a
 * refused match (400, 422 with `{error}`) rejects with the server's reason, which TrackerMatch shows.
 */
import type { TrackerPerson } from '../../../design-system/index.d.ts';
import type { MatchOffer, MatchSource } from '../application/match.ts';
import { answered, everyOf, fieldOf, jsonRequest, namedOf, readRequest } from './serverAnswer.ts';
import type { Fetch } from './serverAnswer.ts';

/** The answers that say nobody here entered by name. */
const NOBODY_NAMED = [401, 403];

/** The offer a value holds, null for none; undefined when it is not one. */
function offerOf(value: unknown): MatchOffer | null | undefined {
  if (value === null) return null;
  const tracker = fieldOf(value, 'tracker');
  const people = everyOf<TrackerPerson>(fieldOf(value, 'people'), namedOf);
  const current = fieldOf(value, 'current');
  const asks = fieldOf(value, 'asks');
  const isCurrent = current === null || typeof current === 'string';
  if (typeof tracker !== 'string' || people === null || !isCurrent || typeof asks !== 'boolean') return undefined;
  return { tracker, people, current, asks };
}

/** The server's answer holding the offer. */
interface Offered {
  error?: string;
  match: unknown;
}

/** The offer a reply holds; rejects when the reply fails or holds none the page can read. */
async function offerIn(reply: Parameters<typeof answered>[0]): Promise<MatchOffer | null> {
  const isOffered = (answer: Partial<Offered>): answer is Offered => offerOf(answer.match) !== undefined;
  return offerOf((await answered(reply, isOffered)).match) ?? null;
}

/** GET reads the offer, PUT keeps a match. */
export function httpMatch(fetchFn: Fetch<'GET' | 'PUT'>): MatchSource {
  return {
    read: async () => {
      const reply = await fetchFn('/api/match', readRequest('GET'));
      return NOBODY_NAMED.includes(reply.status) ? null : offerIn(reply);
    },
    keep: async (person, signal) => {
      const sent = { ...jsonRequest('PUT', { person }), ...(signal && { signal }) };
      const offer = await offerIn(await fetchFn('/api/match', sent));
      if (offer === null) throw new Error('The server kept the match but offers nothing');
      return offer;
    },
  };
}
