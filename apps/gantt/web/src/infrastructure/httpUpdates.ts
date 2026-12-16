// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's versions and updates (`GET` and `POST /api/updates`, `apps/gantt/server/src/interface/updates.ts`)
 * as the page's UpdatesSource.
 */
import type { UpdatesSource } from '../application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import { answered, jsonRequest, type Fetch } from './serverAnswer.ts';

interface Status {
  updates: ServerUpdates;
  error?: string;
}

interface Started {
  progress: unknown;
  error?: string;
}

/** Whether a value is the server's answer: its version, build, build time and problem are all there. */
function isUpdates(value: unknown): value is ServerUpdates {
  if (typeof value !== 'object' || value === null || !('problem' in value)) return false;
  const hasTexts = ['current', 'build', 'builtAt'].every((key) => typeof Reflect.get(value, key) === 'string');
  return hasTexts && (value.problem === null || typeof value.problem === 'string');
}

const hasUpdates = (answer: Partial<Status>): answer is Status => isUpdates(answer.updates);
const hasStarted = (answer: Partial<Started>): answer is Started => answer.progress !== undefined;

/** GET /api/updates reads, POST /api/updates starts an update. */
export function httpUpdates(fetchFn: Fetch<'GET' | 'POST'>): UpdatesSource {
  return {
    status: async () =>
      (
        await answered(
          await fetchFn('/api/updates', { method: 'GET', headers: { Accept: 'application/json' } }),
          hasUpdates,
        )
      ).updates,
    start: async (version: string) => {
      await answered(await fetchFn('/api/updates', jsonRequest('POST', { version })), hasStarted);
    },
  };
}
