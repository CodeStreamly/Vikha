// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the server answers what goes wrong: readable 4xx, reported 502 and 500 with the request id, JSON only.
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'vitest';
import type { KeptSettings } from '../../src/domain/conflict.ts';
import { StoreAwayError, type SettingsStore } from '../../src/application/ports.ts';
import { StderrReporter } from '../../src/infrastructure/telemetry/stderr.ts';
import { PageError } from '../../src/interface/bodies.ts';
import { LOG } from '../../src/interface/log.ts';
import { emptyCopyRefusal } from '../access.ts';
import { makeEmail } from '../factories.ts';
import { logged } from '../logging.ts';
import { ask, ERROR, folder, get, KeptReports, running, server, services } from '../serving.ts';

/** A report as the page sends it. */
const REPORT = JSON.stringify({
  error: { name: 'TypeError', message: 'x is undefined', stack: 'at draw (gantt.js:1)' },
  context: {},
});

/** Settings whose database is gone. */
class BrokenSettings implements SettingsStore {
  /** Fails. */
  read(): Promise<KeptSettings | null> {
    return Promise.reject(new Error('the settings table is gone'));
  }

  /** Fails. */
  keep(document: string): Promise<KeptSettings> {
    return Promise.reject(new Error(document));
  }
}

/** Settings in a copy that holds no workspace: none to read, and a save refused with why. */
class EmptyCopySettings implements SettingsStore {
  /** None. */
  read(): Promise<KeptSettings | null> {
    return Promise.resolve(null);
  }

  /** Refused. */
  keep(): Promise<KeptSettings> {
    return emptyCopyRefusal();
  }
}

/** Send the page's report and keep what the reporter got. */
async function reported(report: string, headers: Record<string, string> = {}): Promise<[number, KeptReports]> {
  const [root, reporter] = [folder(), new KeptReports()];
  const answer = await running(await services(root, reporter), root, (url) =>
    ask(`${url}/api/errors`, { method: 'POST', body: report, headers }),
  );
  return [answer.status, reporter];
}

afterEach(() => {
  LOG.sink = process.stderr;
});

test('a safe request id is kept and any other replaced', async () => {
  const ids = await server(async (url) => {
    const id = async (headers: Record<string, string>): Promise<string> =>
      (await ask(`${url}/health`, { headers })).headers['x-request-id'] ?? '';
    return [await id({ 'X-Request-Id': 'page-1234.abc' }), await id({ 'X-Request-Id': 'no good' }), await id({})];
  });
  const [kept, unsafe, fresh] = ids;
  assert.equal(kept, 'page-1234.abc');
  assert.match(unsafe ?? '', /^[0-9a-f]{32}$/u);
  assert.notEqual(unsafe, fresh);
});

test('the unexpected is reported and answered 500 with the logged code', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const broken = { ...(await services(root, reporter)), settings: new BrokenSettings() };
  const [answer, lines] = await logged(() => running(broken, root, (url) => ask(`${url}/api/settings`)));
  const body = ERROR.extend({ code: ERROR.shape.error }).parse(JSON.parse(answer.body));
  const errors = lines.filter((line) => line['level'] === 'error');
  assert.deepEqual([answer.status, body.error], [500, 'Something went wrong on the server']);
  assert.equal(body.code, answer.headers['x-request-id']);
  assert.equal(errors[0]?.['request_id'], body.code);
  const [[error, context] = [null, {}]] = reporter.reports;
  assert.deepEqual(
    [String(error), context['request_id'], context['path']],
    ['Error: the settings table is gone', body.code, '/api/settings'],
  );
  assert.doesNotMatch(answer.body, /at |Error:/u);
});

test('a database that is away is a reported 503 that says when to try again, whatever was asked for', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const served = await services(root, reporter);
  const away = (): Promise<never> => Promise.reject(new StoreAwayError('The database is away: refused'));
  Object.assign(served.plan, { refresh: away, pulledAt: away });
  const [[health, refresh], lines] = await logged(() =>
    running(served, root, async (url) => [
      await ask(`${url}/health`),
      await ask(`${url}/api/refresh`, { method: 'POST' }),
    ]),
  );
  const told = [health, refresh].map((answer) => [
    answer.status,
    answer.headers['retry-after'],
    JSON.parse(answer.body) as unknown,
  ]);
  const said = (answer: typeof health): object => ({
    error: 'Vikha cannot reach its database right now: try again in a minute',
    code: answer.headers['x-request-id'],
    reason: 'database-away',
  });
  assert.deepEqual(told, [
    [503, '60', said(health)],
    [503, '60', said(refresh)],
  ]);
  const errors = lines.filter((line) => line['level'] === 'error').map((line) => line['message']);
  assert.deepEqual(errors, ['StoreAwayError answered 503', 'StoreAwayError answered 503']);
  assert.equal(reporter.reports.length, 2);
});

test('a refresh the tracker cannot answer is a reported 502 that names the reason', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const served = await services(root, reporter);
  Object.assign(served.plan, { refresh: () => Promise.reject(new Error('the tracker did not answer')) });
  const [status, body] = await running(served, root, (url) => get(`${url}/api/refresh`, { method: 'POST' }));
  assert.deepEqual(
    [status, ERROR.parse(body).error, reporter.reports.length],
    [502, 'The refresh failed: the tracker did not answer', 1],
  );
});

test('a refresh with no tracker is a 409 that reports nothing, while a failing NBU is a reported 502', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const [refresh, nbu] = await running(await services(root, reporter), root, async (url) => [
    await get(`${url}/api/refresh`, { method: 'POST' }),
    await get(`${url}/api/rates?date=2025-12-01&currency=EUR`),
  ]);
  assert.deepEqual([refresh[0], nbu[0]], [409, 502]);
  assert.match(ERROR.parse(refresh[1]).error, /^No tracker account/u);
  assert.equal(ERROR.parse(nbu[1]).error, 'the NBU rates did not come: TypeError');
  assert.deepEqual(
    reporter.reports.map(([error]) => (error instanceof Error ? error.name : '')),
    ['TypeError'],
  );
});

test('what the caller can fix is a readable 4xx in JSON', async () => {
  const [missing, unknown, method, tooLong, empty] = await server(async (url) => [
    await get(`${url}/nothing.js`),
    await get(`${url}/api/nothing`, { method: 'POST', body: '{}' }),
    await ask(`${url}/api/plan`, { method: 'PATCH' }),
    await ask(`${url}/api/settings`, { method: 'PUT', body: '{}', headers: { 'Content-Length': '0' } }),
    await get(`${url}/api/costs`, { method: 'POST' }),
  ]);
  assert.deepEqual(missing, [404, { error: 'Not Found' }]);
  assert.deepEqual(unknown, [404, { error: 'Not Found' }]);
  assert.equal(method.status, 501);
  assert.match(method.headers['content-type'] ?? '', /^application\/json/u);
  assert.deepEqual([tooLong.status, empty[0]], [400, 400]);
});

test('the page reports an error it caught', async () => {
  const [status, reporter] = await reported(REPORT, { 'X-Request-Id': 'page-report-1' });
  const [[error, context] = [null, {}]] = reporter.reports;
  assert.equal(status, 202);
  assert.ok(error instanceof PageError);
  assert.equal(error.message, 'TypeError: x is undefined');
  assert.deepEqual(context, { source: 'page', request_id: 'page-report-1', page_stack: 'at draw (gantt.js:1)' });
});

test('a page report leaves through the real reporter, scrubbed', async () => {
  const written: string[] = [];
  const root = folder();
  const served = {
    ...(await services(root, new KeptReports())),
    reporter: new StderrReporter({ write: (text: string) => written.push(text) }),
  };
  const report = REPORT.replace('x is undefined', `${makeEmail()} paid $1,234.50`).replace(
    'gantt.js:1',
    'gantt.js:1 token=sk-0123456789abcdef',
  );
  const answer = await running(served, root, (url) =>
    ask(`${url}/api/errors`, { method: 'POST', body: report, headers: { 'X-Request-Id': 'page-report-2' } }),
  );
  const line: unknown = JSON.parse(written.join(''));
  assert.equal(answer.status, 202);
  assert.ok(typeof line === 'object' && line !== null && 'message' in line && 'context' in line);
  assert.equal(line.message, 'TypeError: [email] paid [money]');
  assert.deepEqual(line.context, {
    source: 'page',
    request_id: 'page-report-2',
    page_stack: 'at draw (gantt.js:1 token=[secret]',
  });
  assert.doesNotMatch(written.join(''), /dana@acme\.example|sk-0123/u);
});

test('a page report without a stack has none in its context', async () => {
  const [, reporter] = await reported(REPORT.replace('"at draw (gantt.js:1)"', 'null'));
  assert.deepEqual(
    reporter.reports.map(([, context]) => Object.keys(context).sort()),
    [['request_id', 'source']],
  );
});

test('a page report that is not one is refused', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const answers = await running(await services(root, reporter), root, async (url) => {
    const send = (body: string, headers: Record<string, string> = {}): Promise<[number, Record<string, unknown>]> =>
      get(`${url}/api/errors`, { method: 'POST', body, headers });
    return [
      await send('{"error": {"name": 1}, "context": {}}'),
      await send(REPORT.replace('x is', 'x'.repeat(17000))),
      await send(REPORT, { Origin: 'https://attacker.example' }),
    ];
  });
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 400, 403],
  );
  assert.match(ERROR.parse(answers[0]?.[1]).error, /^not a report the chart sends/u);
  assert.deepEqual(reporter.reports, []);
});

test('settings saved in a copy that holds no workspace are a 400 that says why, and nothing is reported', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const empty = { ...(await services(root, reporter)), settings: new EmptyCopySettings() };
  const body = '{"settings": {"lang": "en"}, "version": null}';
  const answer = await running(empty, root, (url) => get(`${url}/api/settings`, { method: 'PUT', body }));
  assert.deepEqual(
    [answer, reporter.reports],
    [[400, { error: 'This copy holds no workspace yet: sign in to make one, then do this again' }], []],
  );
});
