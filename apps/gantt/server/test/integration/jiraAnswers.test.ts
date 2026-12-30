// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Jira answers that leave out what they may, over a fake network: a page without issues, totals or the last-page
 * flag, an item without fields or history, and a cache state without stamps.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { JiraApi } from '../../src/infrastructure/atlassian/jira.ts';
import { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import type { Atlassian } from '../../src/infrastructure/atlassian/site.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { answer } from '../http.ts';
import { makeOneProjectAccount } from '../jiraSite.ts';

/** An account whose site answers each request with this; the paths asked are kept in `asked`. */
function fakeAccount(answerOf: (url: URL, request: HttpRequest) => HttpAnswer, asked: string[] = []): Atlassian {
  const send = (request: HttpRequest): Promise<HttpAnswer> => {
    const url = new URL(request.url);
    asked.push(url.pathname.split('/').at(-1) ?? '');
    return Promise.resolve(answerOf(url, request));
  };
  return makeOneProjectAccount(send);
}

test('the index ends on a page without issues or a next page, and an item without its stamp has an empty one', async () => {
  const account = fakeAccount((_url, request) =>
    (request.body ?? '').includes('nextPageToken')
      ? answer({})
      : answer({ issues: [{ key: 'AC-1', fields: {} }], nextPageToken: 'p2' }),
  );
  const index = await new JiraApi(account, ['AC']).index({
    projects: [{ id: '1', key: 'AC', name: 'Acme' }],
    telling: [],
  });
  assert.deepEqual(Object.fromEntries(index.stamps), { 'AC-1': '' });
});

test('the index goes on after a page that says it is not the last, and ends on the one that says it is', async () => {
  const pages = [
    { issues: [{ key: 'AC-1', fields: { updated: 'a' } }], nextPageToken: 'p2', isLast: false },
    { issues: [{ key: 'AC-2', fields: { updated: 'b' } }], nextPageToken: 'p3', isLast: true },
    { issues: [{ key: 'AC-3', fields: { updated: 'c' } }] },
  ];
  const { stamps } = await new JiraApi(
    fakeAccount(() => answer(pages.shift() ?? {})),
    ['AC'],
  ).index({ projects: [{ id: '1', key: 'AC', name: 'Acme' }], telling: [] });
  assert.deepEqual(Object.fromEntries(stamps), { 'AC-1': 'a', 'AC-2': 'b' });
});

/** How a read of a list without an end fails. */
const ENDLESS = { name: 'EndlessListError', message: 'The list goes on past the pages read of it' };

/** How many answers are asked of a site that always gives one more page before the search or the item is given up. */
async function askedOfEndless(read: 'search' | 'changelog' | 'worklog', page: string): Promise<number> {
  const asked: string[] = [];
  const item = { key: 'AC-8', fields: { timespent: 60 }, changelog: { total: read === 'changelog' ? 1 : 0 } };
  const account = fakeAccount((url) => answer(url.pathname.endsWith('/AC-8') ? item : page), asked);
  const api = new JiraApi(account, ['AC']);
  const projects = [{ id: '1', key: 'AC', name: 'Acme' }];
  await assert.rejects(read === 'search' ? api.index({ projects, telling: [] }) : api.item('AC-8', []), ENDLESS);
  return asked.length;
}

test('a list that never ends is given up on after two thousand pages, of a search and of an item alike', async () => {
  const logged = JSON.stringify({ worklogs: [{ timeSpentSeconds: 60 }], total: 1_000_000 });
  assert.deepEqual(
    [
      await askedOfEndless('search', '{"issues":[],"nextPageToken":"more"}'),
      await askedOfEndless('changelog', '{"values":[{"created":"2026-11-01T10:00:00.000+0200"}],"isLast":false}'),
      await askedOfEndless('worklog', logged),
    ],
    [2000, 2001, 2001],
  );
});

/** A page of 32 MB: what it begins and ends with, and one long word between. */
function makeLongPage(start: string, end: string): string {
  return `${start}${'x'.repeat(32 * 1024 * 1024 - start.length - end.length)}${end}`;
}

test('one of long pages is given up on once more than 256 MB of them were read', async () => {
  const search = makeLongPage('{"issues":[],"nextPageToken":"', '"}');
  const history = makeLongPage('{"values":[{"created":"', '"}],"isLast":false}');
  assert.deepEqual([await askedOfEndless('search', search), await askedOfEndless('changelog', history)], [9, 9]);
});

test('an index that names a task by no key of a Jira task is refused whole', async () => {
  const issues = ['AC-1', '../AC-2'].map((key) => ({ key, fields: {} }));
  const api = new JiraApi(
    fakeAccount(() => answer({ issues })),
    ['AC'],
  );
  await assert.rejects(api.index({ projects: [{ id: '1', key: 'AC', name: 'Acme' }], telling: [] }), /"key"/u);
});

test('an item without fields or history is kept with empty ones and no worklogs', async () => {
  const asked: string[] = [];
  const item = await new JiraApi(
    fakeAccount(() => answer({ key: 'AC-3' }), asked),
    ['AC'],
  ).item('AC-3', []);
  assert.deepEqual(item, { key: 'AC-3', fields: {}, changelog: { histories: [] }, worklogs: [] });
  assert.deepEqual(asked, ['AC-3']);
});

test('a history page that says neither whether it is the last nor the total ends the history', async () => {
  const asked: string[] = [];
  const history = { created: '2026-11-01T10:00:00.000+0200', items: [] };
  const account = fakeAccount(
    (url) =>
      url.pathname.endsWith('/changelog')
        ? answer({ values: [history] })
        : answer({ key: 'AC-7', fields: { summary: 'S' }, changelog: { total: 3 } }),
    asked,
  );
  const item = await new JiraApi(account, ['AC']).item('AC-7', []);
  assert.deepEqual([item.changelog?.histories, asked], [[history], ['AC-7', 'changelog']]);
});

test('a history page without entries ends the history', async () => {
  const account = fakeAccount((url) =>
    url.pathname.endsWith('/changelog') ? answer({}) : answer({ key: 'AC-6', changelog: { histories: [], total: 1 } }),
  );
  assert.deepEqual((await new JiraApi(account, ['AC']).item('AC-6', [])).changelog, { histories: [] });
});

test('a history page without the last-page flag ends once its total is held', async () => {
  const asked: string[] = [];
  const account = fakeAccount((url) => {
    if (!url.pathname.endsWith('/changelog')) return answer({ key: 'AC-8', changelog: { histories: [], total: 2 } });
    const start = Number(url.searchParams.get('startAt'));
    return answer({ values: [{ created: `2026-11-0${String(start + 1)}T10:00:00.000+0200` }], total: 2 });
  }, asked);
  const item = await new JiraApi(account, ['AC']).item('AC-8', []);
  assert.deepEqual(
    [item.changelog?.histories?.map((entry) => entry.created), asked],
    [
      ['2026-11-01T10:00:00.000+0200', '2026-11-02T10:00:00.000+0200'],
      ['AC-8', 'changelog', 'changelog'],
    ],
  );
});

test('a worklog page without worklogs or a total ends the worklogs', async () => {
  const asked: string[] = [];
  const account = fakeAccount(
    (url) => (url.pathname.endsWith('/worklog') ? answer({}) : answer({ key: 'AC-9', fields: { timespent: 600 } })),
    asked,
  );
  const item = await new JiraApi(account, ['AC']).item('AC-9', []);
  assert.deepEqual([item.worklogs, asked], [[], ['AC-9', 'worklog']]);
});

test('a worklog page without a total ends the worklogs after its rows', async () => {
  const log = { author: { accountId: 'dev-1' }, started: '2026-12-01T10:00:00.000+0200', timeSpentSeconds: 600 };
  const account = fakeAccount((url) =>
    url.pathname.endsWith('/worklog')
      ? answer({ worklogs: [log] })
      : answer({ key: 'AC-9', fields: { timespent: 600 } }),
  );
  assert.deepEqual((await new JiraApi(account, ['AC']).item('AC-9', [])).worklogs, [log]);
});

test('a cache of the current schema without stamps fetches every item again', async () => {
  const asked: string[] = [];
  const account = fakeAccount(
    (_url, request) =>
      request.method === 'POST'
        ? answer({ issues: [{ key: 'AC-1', fields: { updated: 'a' } }], isLast: true })
        : answer({ key: 'AC-1' }),
    asked,
  );
  const cache = new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-cache-')));
  cache.writeState({ schema: 3 });
  await new JiraMirror(new JiraApi(account, ['AC']), cache, () => '2026-12-03T19:40').pull();
  assert.deepEqual([asked, cache.state().updated], [['jql', 'AC-1'], { 'AC-1': 'a' }]);
});

test('a history that says it goes on and answers an empty page ends there', async () => {
  const asked: string[] = [];
  const account = fakeAccount(
    (url) =>
      url.pathname.endsWith('/changelog')
        ? answer({ isLast: asked.length > 5 })
        : answer({ key: 'AC-6', changelog: { total: 1 } }),
    asked,
  );
  await new JiraApi(account, ['AC']).item('AC-6', []);
  assert.deepEqual(asked, ['AC-6', 'changelog']);
});
