// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan over HTTP: which request pulls Jira and which reads the last plan, and how the server's answers come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpPlanSource } from '../../src/infrastructure/httpPlanSource.ts';
import { fakeServer as server, plan } from '../fixtures.ts';

void test('refresh is POST /api/refresh, last is GET /api/plan', async () => {
  const s = server(200, { plan: plan() });
  const source = httpPlanSource(s.fetchFn);
  await source.refresh();
  await source.last();
  assert.deepEqual(s.calls, ['POST /api/refresh', 'GET /api/plan']);
});

void test("the server's error message is the rejection", async () => {
  const s = server(502, { error: 'No Atlassian credentials' });
  await assert.rejects(httpPlanSource(s.fetchFn).refresh(), /No Atlassian credentials/);
});

void test('a body without a plan is an error, never an empty chart', async () => {
  const s = server(200, 'not json');
  await assert.rejects(httpPlanSource(s.fetchFn).last(), /HTTP 200/);
});

void test("the server's address of a task becomes the design system's, and nothing else of the plan changes", async () => {
  const { jiraBase, ...rest } = plan();
  const s = server(200, { plan: { ...rest, taskUrlBase: jiraBase } });
  assert.deepEqual(await httpPlanSource(s.fetchFn).last(), plan());
});
