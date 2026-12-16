// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's settings (`GET` and `PUT /api/settings`, `apps/gantt/server/src/interface/money.ts`) as the page's
 * SettingsStore.
 */
import type { SettingsStore, SharedSettings } from '../application/ports.ts';
import { answered } from './serverAnswer.ts';
import type { Reply } from './serverAnswer.ts';

type Fetch = (
  input: string,
  init: { method: 'GET' | 'PUT'; headers: Record<string, string>; body?: string },
) => Promise<Reply>;

interface Answer {
  settings: Partial<SharedSettings> | null;
  error?: string;
}

const hasSettings = (answer: Partial<Answer>): answer is Answer => answer.settings !== undefined;
const answer = (reply: Reply): Promise<Answer> => answered(reply, hasSettings);

/** GET /api/settings reads, PUT /api/settings keeps. */
export function httpSettings(fetchFn: Fetch): SettingsStore {
  return {
    read: async () =>
      (await answer(await fetchFn('/api/settings', { method: 'GET', headers: { Accept: 'application/json' } })))
        .settings,
    save: async (settings: SharedSettings) => {
      await answer(
        await fetchFn('/api/settings', {
          method: 'PUT',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(settings),
        }),
      );
    },
  };
}
