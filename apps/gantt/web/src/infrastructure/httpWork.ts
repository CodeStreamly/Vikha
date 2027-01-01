// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses, types and priorities at the local server (`POST /api/workspace/work`,
 * `apps/gantt/server/src/interface/work.ts`) as the page's WorkStore.
 */
import type { WorkStore } from '../application/work.ts';
import { bodyOf, jsonRequest, type Fetch } from './serverAnswer.ts';
import { listsIn, workRefusalOf } from './workAnswer.ts';

/** The lists over HTTP: each change posted with why, the lists after it answered. */
export function httpWork(fetchFn: Fetch<'POST'>): WorkStore {
  return {
    change: async (change, comment) => {
      const reply = await fetchFn('/api/workspace/work', jsonRequest('POST', { change, comment }));
      const body = await bodyOf(reply);
      const lists = reply.ok ? listsIn(body) : null;
      if (lists === null) throw workRefusalOf(reply.status, body);
      return lists;
    },
  };
}
