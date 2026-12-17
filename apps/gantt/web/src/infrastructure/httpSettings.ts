// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's settings (`GET` and `PUT /api/settings`, `apps/gantt/server/src/interface/money.ts`) as the page's
 * SettingsStore, each with its version.
 */
import type { KeptSettings, SettingsStore, SharedSettings } from '../application/ports.ts';
import { answered, jsonRequest } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

interface Answer {
  settings: Partial<SharedSettings> | null;
  version: number | null;
  error?: string;
}

const hasSettings = (answer: Partial<Answer>): answer is Answer =>
  answer.settings !== undefined && answer.version !== undefined;
const answer = (reply: Reply): Promise<Answer> => answered(reply, hasSettings);

/** The kept settings of an answer, or null when nobody saved any yet. */
function keptOf({ settings, version }: Answer): KeptSettings | null {
  return settings === null || version === null ? null : { settings, version };
}

/** GET /api/settings reads, PUT /api/settings keeps over the version the page has. */
export function httpSettings(fetchFn: Fetch<'GET' | 'PUT'>): SettingsStore {
  return {
    read: async () =>
      keptOf(await answer(await fetchFn('/api/settings', { method: 'GET', headers: { Accept: 'application/json' } }))),
    save: async (settings: SharedSettings, version: number | null) => {
      const kept = keptOf(await answer(await fetchFn('/api/settings', jsonRequest('PUT', { settings, version }))));
      if (kept === null) throw new Error('The server kept no settings');
      return kept.version;
    },
  };
}
