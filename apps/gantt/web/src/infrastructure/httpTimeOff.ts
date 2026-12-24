// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoint of the time off (`apps/gantt/server/src/interface/timeOff.ts`) as the page's TimeOffStore. */
import type { KeptTimeOff } from '@vikha/domain';
import type { TimeOffStore } from '../application/timeOff.ts';
import { answered, jsonRequest, type Fetch } from './serverAnswer.ts';

/** What the endpoint answers: the time off as kept, or why it was refused. */
interface Kept {
  timeOff: KeptTimeOff;
  error?: string;
}

const hasTimeOff = (answer: Partial<Kept>): answer is Kept => answer.timeOff !== undefined;

/** The time off over HTTP: what a person enters of it and the change, over the length of the history it was opened with. */
export function httpTimeOff(fetchFn: Fetch<'POST'>): TimeOffStore {
  return {
    save: async ({ id, person, from, to, log = [], ...said }, change) => {
      const { hours = null, kind = 'other', note = '', reason = '' } = said;
      const off = { person, from, to, hours, kind, note, reason };
      const sent = jsonRequest('POST', { id: id ?? null, seen: log.length, off, change });
      return (await answered(await fetchFn('/api/time-off', sent), hasTimeOff)).timeOff;
    },
  };
}
