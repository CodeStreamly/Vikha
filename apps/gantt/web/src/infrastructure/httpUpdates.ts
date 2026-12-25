// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's versions and updates (`GET` and `POST /api/updates`, `POST /api/updates/check`, `PUT /api/updates/channel`,
 * `PUT /api/updates/night`, `apps/gantt/server/src/interface/updates.ts`)
 * as the page's UpdatesSource.
 */
import type { UpdatesSource } from '../application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import { answered, jsonRequest, type Fetch, readRequest } from './serverAnswer.ts';

interface Status {
  updates: ServerUpdates;
  error?: string;
}

/** What the server answers once it did what was asked: an update's progress, the channel kept, or how night updates stand. */
interface Done {
  progress?: unknown;
  channel?: unknown;
  night?: unknown;
  error?: string;
}

/** Whether a value is the server's answer: its version, build, build time and problem are all there. */
function isUpdates(value: unknown): value is ServerUpdates {
  if (typeof value !== 'object' || value === null || !('problem' in value)) return false;
  const hasTexts = ['current', 'build', 'builtAt'].every((key) => typeof Reflect.get(value, key) === 'string');
  return hasTexts && (value.problem === null || typeof value.problem === 'string');
}

const hasUpdates = (answer: Partial<Status>): answer is Status => isUpdates(answer.updates);

/** Whether the answer holds what was asked for. */
function didSay(key: Exclude<keyof Done, 'error'>): (answer: Partial<Done>) => answer is Done {
  return (answer): answer is Done => answer[key] !== undefined;
}

/** GET /api/updates reads, POST /api/updates/check reads after asking the releases now, POST /api/updates starts an update, PUT /api/updates/channel keeps the channel, PUT /api/updates/night turns the night updates. */
export function httpUpdates(fetchFn: Fetch<'GET' | 'POST' | 'PUT'>): UpdatesSource {
  return {
    status: async () => (await answered(await fetchFn('/api/updates', readRequest('GET')), hasUpdates)).updates,
    check: async () => (await answered(await fetchFn('/api/updates/check', readRequest('POST')), hasUpdates)).updates,
    start: async (version: string) => {
      await answered(await fetchFn('/api/updates', jsonRequest('POST', { version })), didSay('progress'));
    },
    choose: async (channel) => {
      await answered(await fetchFn('/api/updates/channel', jsonRequest('PUT', { channel })), didSay('channel'));
    },
    turnNight: async (isOn) => {
      await answered(await fetchFn('/api/updates/night', jsonRequest('PUT', { on: isOn })), didSay('night'));
    },
  };
}
