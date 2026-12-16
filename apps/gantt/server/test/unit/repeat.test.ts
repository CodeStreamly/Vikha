// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A job on a timer: it runs every period, a failed run is reported and the next one still runs (Vitest's fake timers).
 */
import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { repeat } from '../../src/infrastructure/repeat.ts';
import { KeptReports } from '../serving.ts';

afterEach(() => {
  vi.useRealTimers();
});

test('the job runs once a period, and a failed run is reported while the next one runs', async () => {
  vi.useFakeTimers();
  const reporter = new KeptReports();
  const runs: string[] = [];
  repeat(
    1000,
    () => {
      runs.push('run');
      return runs.length === 1 ? Promise.reject(new Error('registry down')) : Promise.resolve();
    },
    reporter,
  );
  await vi.advanceTimersByTimeAsync(999);
  assert.deepEqual(runs, []);
  await vi.advanceTimersByTimeAsync(2001);
  assert.deepEqual(runs, ['run', 'run', 'run']);
  assert.deepEqual(
    reporter.reports.map(([error, context]) => [String(error), context]),
    [['Error: registry down', { source: 'repeat' }]],
  );
  vi.clearAllTimers();
});
