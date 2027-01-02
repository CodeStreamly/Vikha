// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save whose answer the database never gave is told to the page and to an agent as one that may have been kept: with no
 * word that nothing was kept, and no advice to ask again.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LostAnswerError } from '../../src/application/ports.ts';
import { settled } from '../../src/interface/agentAnswers.ts';
import { makeApp } from '../../src/interface/http.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What the page and an agent are told. */
const NOT_KNOWN = 'no answer from the server, so it is not known whether it was kept';

/** What the save failed with. */
const LOST = new LostAnswerError('The database did not say whether it kept the save: Query read timeout');

/** The services of a copy whose saves of tasks and whose refresh have no answer, and its reports. */
async function makeLossy() {
  const reporter = new KeptReports();
  const served = await services(folder(), reporter);
  const lost = (): Promise<never> => Promise.reject(LOST);
  Object.assign(served.tasks, { add: lost });
  Object.assign(served.plan, { refresh: lost });
  return { served, reporter };
}

test.each([
  ['/api/tasks', makeTaskAdding()],
  ['/api/refresh', {}],
])('the page is told of a save at %s that it is not known, with the code of its request alone', async (path, sent) => {
  const { served, reporter } = await makeLossy();
  const body = JSON.stringify(sent);
  const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', 'Content-Length': String(body.length) };
  const app = makeApp(served, { static: folder(), hosts: new Set() });
  const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { method: 'POST', body, headers }));
  const code = answer.headers.get('X-Request-Id');
  assert.deepEqual([answer.status, await answer.json()], [500, { error: NOT_KNOWN, code }]);
  assert.deepEqual([answer.headers.get('Retry-After'), reporter.reports.map(([error]) => error)], [null, [LOST]]);
});

test('an agent is told the same of its save, which is reported', async () => {
  const { served, reporter } = await makeLossy();
  const said = await settled(served, () => Promise.reject(LOST));
  assert.deepEqual(said, { content: [{ type: 'text', text: NOT_KNOWN }], isError: true });
  assert.deepEqual(reporter.reports, [[LOST, { source: 'mcp' }]]);
});
