// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What closes after the server: in turn, once it has closed, a failure reported and the rest still closed. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'vitest';
import { servingUntilClosed } from '../../src/infrastructure/shutdown.ts';
import { KeptReports } from '../serving.ts';

test('the steps run in turn only once the server has closed, and a failing one does not stop the rest', async () => {
  const done: string[] = [];
  const reporter = new KeptReports();
  const full = new Error('the queues did not stop');
  const { server, stopped } = servingUntilClosed(
    createServer(),
    [
      () => Promise.reject(full),
      () => {
        done.push('database');
        return Promise.resolve();
      },
    ],
    reporter,
  );
  const before = [...done];
  server.close();
  await stopped;
  assert.deepEqual([before, done, reporter.reports], [[], ['database'], [[full, { source: 'shutdown' }]]]);
});
