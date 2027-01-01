// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Jira pulled into the cache, and the Confluence priorities table, over a fake network.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { ConfluencePriorities, parsePriorities } from '../../src/infrastructure/atlassian/confluence.ts';
import { PrioritiesUnreadError } from '../../src/domain/pullFailure.ts';
import { JiraApi } from '../../src/infrastructure/atlassian/jira.ts';
import { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { headersOf, type Atlassian } from '../../src/infrastructure/atlassian/site.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { answer, RecordedWaits } from '../http.ts';
import { BY_FIELD, makeOneProjectAccount } from '../jiraSite.ts';

/** Jira as a function of each request; the requests are kept. */
class FakeSite {
  readonly asked: HttpRequest[] = [];
  round = 1;
  readonly #answer: (request: HttpRequest, site: FakeSite) => HttpAnswer;

  /** A site answering with this. */
  constructor(answerOf: (request: HttpRequest, site: FakeSite) => HttpAnswer) {
    this.#answer = answerOf;
  }

  /** The account over this site. */
  fakeAccount(): Atlassian {
    const send = (request: HttpRequest): Promise<HttpAnswer> => {
      this.asked.push(request);
      return Promise.resolve(this.#answer(request, this));
    };
    return makeOneProjectAccount(send);
  }

  /** The last part of each path asked with GET, from the first `since` on. */
  fetched(since = 0): string[] {
    return this.asked
      .slice(since)
      .filter((r) => r.method === 'GET')
      .map((r) => new URL(r.url).pathname.split('/').at(-1) ?? '');
  }
}

/** Jira with two items; the second changes between pulls, the first is deleted on the second pull. */
function twoItems(request: HttpRequest, site: FakeSite): HttpAnswer {
  if (request.method === 'POST') {
    const issues = site.round === 1 ? [{ key: 'AC-1', fields: { updated: 'a' } }] : [];
    return answer({
      issues: [...issues, { key: 'AC-2', fields: { updated: `u${String(site.round)}` } }],
      isLast: true,
    });
  }
  const key = new URL(request.url).pathname.split('/').at(-1);
  return answer({ key, fields: { summary: key }, changelog: { histories: [], total: 0 } });
}

/** The second item has time spent and three worklogs, answered two to a page. */
function logged(request: HttpRequest): HttpAnswer {
  const url = new URL(request.url);
  if (url.pathname.endsWith('/worklog')) {
    const start = Number(url.searchParams.get('startAt'));
    const logs = [1, 2, 3].map((n) => ({
      author: { accountId: 'dev-1' },
      started: `2026-12-0${String(n)}T10:00:00.000+0200`,
      timeSpentSeconds: 3600,
    }));
    return answer({ worklogs: logs.slice(start, start + 2), startAt: start, total: 3 });
  }
  const key = url.pathname.split('/').at(-1);
  return answer({
    key,
    fields: { summary: key, timespent: key === 'AC-2' ? 10800 : null },
    changelog: { histories: [], total: 0 },
  });
}

/** The fields every site is asked for, before those of its own. */
const USUAL_FIELDS =
  'summary,issuetype,status,parent,duedate,assignee,labels,issuelinks,created,resolutiondate,timeoriginalestimate,timespent,comment,updated,project';

/** A site of two items, pulled once into a new cache. */
async function pulledOnce(): Promise<{ site: FakeSite; cache: JiraCache; mirror: JiraMirror }> {
  const site = new FakeSite(twoItems);
  const cache = new JiraCache(cacheFolder());
  const mirror = mirrorOf(site, cache);
  await mirror.pull();
  return { site, cache, mirror };
}

/** A new cache folder. */
function cacheFolder(): string {
  return mkdtempSync(join(tmpdir(), 'vikha-cache-'));
}

/** A mirror of this site in a new cache. */
function mirrorOf(site: FakeSite, cache = new JiraCache(cacheFolder())): JiraMirror {
  return new JiraMirror(new JiraApi(site.fakeAccount(), ['AC'], BY_FIELD), cache, () => '2026-12-03T19:40');
}

test('worklogs come with an item that has time spent', async () => {
  const site = new FakeSite(logged);
  const api = new JiraApi(site.fakeAccount(), ['AC']);
  assert.equal((await api.item('AC-2', [])).worklogs?.length, 3);
  assert.deepEqual((await api.item('AC-1', [])).worklogs, []);
  const starts = site.asked.map((r) => new URL(r.url).searchParams.get('startAt'));
  assert.deepEqual(
    [site.fetched(), starts],
    [
      ['AC-2', 'worklog', 'worklog', 'AC-1'],
      [null, '0', '2', null],
    ],
  );
});

test.each([1, 2])('a cache of the older schema %d is fetched again once', async (olderSchema) => {
  const { site, cache, mirror } = await pulledOnce();
  cache.writeState({ ...cache.state(), schema: olderSchema });
  const before = site.asked.length;
  await mirror.pull();
  assert.deepEqual(site.fetched(before).sort(), ['AC-1', 'AC-2']);
  const again = site.asked.length;
  await mirror.pull();
  assert.deepEqual(site.fetched(again), []);
});

test('a mirror of a site shaped another way fetches every item again once, asking for its own fields', async () => {
  const site = new FakeSite(twoItems);
  const cache = new JiraCache(cacheFolder());
  await mirrorOf(site, cache).pull();
  const fields = { project: 'customfield_20001', start: 'customfield_20002' };
  const shape = { ...USUAL_SHAPE, fields, way: { by: 'field' as const, field: fields.project } };
  const reshaped = new JiraMirror(new JiraApi(site.fakeAccount(), ['AC'], shape), cache, () => '2026-12-03T19:41');
  const before = site.asked.length;
  await reshaped.pull();
  const asked = site.asked
    .slice(before)
    .filter((r) => r.method === 'GET')
    .map((r) => [new URL(r.url).searchParams.get('fields'), new URL(r.url).searchParams.get('expand')]);
  const again = site.asked.length;
  await reshaped.pull();
  const own = `${USUAL_FIELDS},customfield_20001,customfield_20002`;
  assert.deepEqual(
    [site.fetched(before).sort(), asked, site.fetched(again)],
    [
      ['AC-1', 'AC-2'],
      [
        [own, 'changelog'],
        [own, 'changelog'],
      ],
      [],
    ],
  );
});

test('a cache kept with the fields the site is asked for now is not fetched again; one kept without them is', async () => {
  const { site, cache, mirror } = await pulledOnce();
  cache.writeState({ ...cache.state(), fields: `${USUAL_FIELDS},customfield_10044,customfield_10015` });
  const same = site.asked.length;
  await mirror.pull();
  const fetchedSame = site.fetched(same);
  cache.writeState({ ...cache.state(), fields: undefined });
  const unnamed = site.asked.length;
  await mirror.pull();
  assert.deepEqual([fetchedSame, site.fetched(unnamed).sort()], [[], ['AC-1', 'AC-2']]);
});

test("the cache keeps a user's account type", () => {
  const cache = new JiraCache(cacheFolder());
  const bot = { accountId: 'bot-1', displayName: 'Automation for Jira', accountType: 'app' };
  cache.save({
    key: 'AC-9',
    fields: { summary: 'x' },
    changelog: { histories: [{ created: '2026-12-01T10:00:00.000+0200', author: bot, items: [] }] },
  });
  assert.deepEqual(cache.item(cache.keys()[0] ?? '').changelog?.histories?.[0]?.author, bot);
});

test('a pull fetches only what changed', async () => {
  const site = new FakeSite(twoItems);
  const mirror = mirrorOf(site);
  await mirror.pull();
  assert.deepEqual(site.fetched().sort(), ['AC-1', 'AC-2']);
  site.round = 2;
  const before = site.asked.length;
  await mirror.pull();
  assert.deepEqual(site.fetched(before), ['AC-2']);
  assert.deepEqual(
    (await mirror.tasks()).map((task) => task.item.key),
    ['AC-2'],
  );
  assert.equal(await mirror.pulledAt(), '2026-12-03T19:40');
});

test('an empty cache was never pulled', async () => {
  assert.equal(await mirrorOf(new FakeSite(twoItems)).pulledAt(), '');
});

test('an answer of the wrong shape fails at the boundary', async () => {
  const site = new FakeSite(() => answer({ key: 'AC-9', fields: { summary: 42 } }));
  await assert.rejects(new JiraApi(site.fakeAccount(), ['AC']).item('AC-9', []), /summary/);
});

test('the priorities table', () => {
  const html =
    '<table><tbody><tr><th><p>Project</p></th><th><p>Priority</p></th></tr>' +
    '<tr><td><p>Acme &mdash; Website</p></td><td><p>9</p></td></tr>' +
    '<tr><td><p>Zeta &amp; Co&#33; &#x41;&unknown;</p></td><td><p>1 ❓ (confirm)</p></td></tr>' +
    '<tr><td><p>Unset</p></td><td><p>❓ not set yet</p></td></tr><tr><td>alone</td></tr></tbody></table>';
  assert.deepEqual(parsePriorities(html), { 'Acme — Website': 9, 'Zeta & Co! A&unknown;': 1 });
});

/** Jira whose search answers in two pages and whose item has more history than one answer holds. */
function paged(request: HttpRequest): HttpAnswer {
  if (request.method === 'POST') {
    const sent: unknown = JSON.parse(request.body ?? '{}');
    const isSecondPage = typeof sent === 'object' && sent !== null && 'nextPageToken' in sent;
    return isSecondPage
      ? answer({ issues: [{ key: 'AC-2', fields: { updated: 'b' } }], isLast: true })
      : answer({ issues: [{ key: 'AC-1', fields: { updated: 'a' } }], nextPageToken: 'p2' });
  }
  const history = { created: '2026-11-01T10:00:00.000+0200', items: [] };
  const url = new URL(request.url);
  if (url.pathname.endsWith('/changelog'))
    return answer({ values: [history], total: 2, isLast: Number(url.searchParams.get('startAt')) >= 1 });
  return answer({ key: 'AC-7', fields: { summary: 'S' }, changelog: { histories: [history], total: 2 } });
}

test('the index follows every page', async () => {
  const { stamps } = await new JiraApi(new FakeSite(paged).fakeAccount(), ['AC']).index({
    projects: [{ id: '1', key: 'AC', name: 'Acme' }],
    telling: [],
  });
  assert.deepEqual(Object.fromEntries(stamps), { 'AC-1': 'a', 'AC-2': 'b' });
});

test('a long history is read page by page', async () => {
  const site = new FakeSite(paged);
  const item = await new JiraApi(site.fakeAccount(), ['AC']).item('AC-7', []);
  assert.equal(item.changelog?.histories?.length, 2);
  assert.deepEqual(site.fetched(), ['AC-7', 'changelog', 'changelog']);
});

test('the priorities are read from the page', async () => {
  const site = new FakeSite(() =>
    answer({ body: { storage: { value: '<table><tr><td>Acme</td><td>7</td></tr></table>' } } }),
  );
  assert.deepEqual(await new ConfluencePriorities(site.fakeAccount(), '42').read(), { Acme: 7 });
  assert.deepEqual(
    site.asked.map((r) => r.url),
    ['https://x/wiki/api/v2/pages/42?body-format=storage'],
  );
  const empty = new FakeSite(() => answer({}));
  const page = new ConfluencePriorities(empty.fakeAccount(), '42');
  assert.deepEqual([await page.read(), page.address], [{}, 'https://x/wiki/api/v2/pages/42']);
});

test('the priorities not read are told by the kind of the failure, with what was answered as its cause', async () => {
  const kindOf = async (given: HttpAnswer): Promise<string | null> => {
    const page = new ConfluencePriorities(new FakeSite(() => given).fakeAccount(), '42');
    const error: unknown = await page.read().catch((thrown: unknown) => thrown);
    return error instanceof PrioritiesUnreadError ? `${error.failure}: ${error.message}; ${String(error.cause)}` : null;
  };
  const told = [await kindOf(answer('', 403)), await kindOf(answer('Kim is locked'))];
  assert.deepEqual(
    told.map((one) => one?.split(';')[0]),
    ['access: The priorities were not read', 'unreadable: The priorities were not read'],
  );
  assert.match(told.join(' '), /HTTP 403 .*Kim is locked/su);
});

test('the session signs in and asks for JSON', () => {
  const headers = headersOf(new FakeSite(twoItems).fakeAccount());
  assert.deepEqual(headers, {
    Authorization: 'Basic bWVAYWNtZS5leGFtcGxlOnRva2Vu',
    Accept: 'application/json',
  });
});

test('the priorities asked for again are named by what they are, not by their page', async () => {
  const waiting = new RecordedWaits();
  const site = new FakeSite((_request, { asked }) => (asked.length === 1 ? answer('', 503) : answer({})));
  await new ConfluencePriorities({ ...site.fakeAccount(), waiting }, '42').read();
  assert.deepEqual(waiting.said, ['Confluence priorities: HTTP 503, trying again in 10s']);
});
