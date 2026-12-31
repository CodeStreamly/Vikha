// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The queues of a copy as the server holds them: started once, started again when they did not start, stopped with it. */
import assert from 'node:assert/strict';
import { PgBoss } from 'pg-boss';
import { test, vi } from 'vitest';
import { Queues } from '../../src/infrastructure/database/jobs.ts';

/** Queues that never ask a database, and how often they were stopped. */
function makeBoss() {
  const boss = new PgBoss('postgres://nobody@localhost/none');
  return { boss, stopping: vi.spyOn(boss, 'stop').mockResolvedValue() };
}

test('queues still starting when the server stops are stopped once they started', async () => {
  const { boss, stopping } = makeBoss();
  const start = Promise.withResolvers<PgBoss>();
  const queues = new Queues(() => start.promise);
  const jobs = queues.jobs();
  const stopped = queues.stop();
  const before = stopping.mock.calls.length;
  start.resolve(boss);
  await Promise.all([jobs, stopped]);
  assert.deepEqual([before, stopping.mock.calls.length], [0, 1]);
});

test('two who ask while the queues start are given the same ones, started once', async () => {
  const { boss } = makeBoss();
  const start = vi.fn(() => Promise.resolve(boss));
  const queues = new Queues(start);
  await Promise.all([queues.jobs(), queues.jobs()]);
  assert.equal(start.mock.calls.length, 1);
});

test('queues that did not start are started again when asked next, and nothing of the failed start is stopped', async () => {
  const { boss, stopping } = makeBoss();
  const start = vi.fn(() => Promise.resolve(boss)).mockRejectedValueOnce(new Error('the base is away'));
  const queues = new Queues(start);
  await assert.rejects(queues.jobs(), /^Error: the base is away$/u);
  await queues.stop();
  const before = stopping.mock.calls.length;
  await queues.jobs();
  assert.deepEqual([before, start.mock.calls.length], [0, 2]);
});

test('queues that fail while the server stops keep it from stopping no longer', async () => {
  const start = Promise.withResolvers<PgBoss>();
  const queues = new Queues(() => start.promise);
  const jobs = assert.rejects(queues.jobs(), /^Error: the base is away$/u);
  const stopped = queues.stop();
  start.reject(new Error('the base is away'));
  await jobs;
  await assert.doesNotReject(stopped);
});
