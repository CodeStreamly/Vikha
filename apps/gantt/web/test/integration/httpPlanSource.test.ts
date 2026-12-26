// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan over HTTP: which request pulls Jira and which reads the last plan, and how the server's answers come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpPlanSource } from '../../src/infrastructure/httpPlanSource.ts';
import { fakeServer as server, makePayment, plan } from '../fixtures.ts';
import { makeWarning } from '../problems.ts';

void test('refresh is POST /api/refresh, last is GET /api/plan', async () => {
  const s = server(200, { plan: plan(), problems: [] });
  const source = httpPlanSource(s.fetchFn);
  await source.refresh();
  await source.last();
  assert.deepEqual(s.calls, ['POST /api/refresh', 'GET /api/plan']);
});

void test("the server's error message is the rejection", async () => {
  const s = server(502, { error: 'No Atlassian credentials' });
  await assert.rejects(httpPlanSource(s.fetchFn).refresh(), /No Atlassian credentials/);
});

void test('a body without a plan, or without its problems, is an error, never an empty chart or list', async () => {
  const bodies = ['not json', { plan: plan() }, { problems: [] }];
  const read = bodies.map((body) => httpPlanSource(server(200, body).fetchFn).last());
  const reasons = await Promise.all(read.map((last) => last.catch((error: unknown) => String(error))));
  assert.deepEqual(reasons, ['Error: HTTP 200', 'Error: HTTP 200', 'Error: HTTP 200']);
});

void test('the invoices of the plan’s payments are drawn as gone to the client, what is not kept of them as not known', async () => {
  const { jiraBase, ...rest } = plan();
  const sent = { id: '#1', number: null, date: '2026-12-01', amount: 1000 };
  const payments = [{ ...makePayment({ id: 'P-1' }), invoices: [sent] }];
  const s = server(200, { plan: { ...rest, payments, taskUrlBase: jiraBase }, problems: [] });
  const read = await httpPlanSource(s.fetchFn).last();
  assert.deepEqual(
    read.payments?.map(({ id, invoices }) => [id, invoices]),
    [['P-1', [{ ...sent, entity: null, from: null, to: null, sent: true }]]],
  );
});

void test("the server's address of a task becomes the design system's, and its problems come with the plan", async () => {
  const read = plan();
  const { jiraBase, ...rest } = read;
  const s = server(200, { plan: { ...rest, taskUrlBase: jiraBase }, problems: [makeWarning()] });
  assert.deepEqual(await httpPlanSource(s.fetchFn).last(), { ...read, problems: [makeWarning()] });
});
