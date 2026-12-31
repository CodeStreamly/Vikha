// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's tracker and its page of priorities are asked only over https and only at a public address, and an
 * answer that sends the request elsewhere is not followed (#317).
 */
import assert from 'node:assert/strict';
import type * as Undici from 'undici';
import { afterEach, test, vi } from 'vitest';
import { trackerSources } from '../../src/infrastructure/atlassian/sources.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { trackerSend } from '../../src/infrastructure/publicAddress.ts';
import { makeEmail, makeRequest } from '../factories.ts';
import { folder } from '../serving.ts';

const { asked } = vi.hoisted(() => ({ asked: new Array<string>() }));

/** The connection's `fetch`: a site that sends every request on to another address, followed unless it is refused. */
vi.mock('undici', async (original) => ({
  ...(await original<typeof Undici>()),
  fetch: (url: string, { redirect }: { readonly redirect: string }) => {
    asked.push(url);
    return redirect === 'error'
      ? Promise.reject(new TypeError('unexpected redirect'))
      : Promise.resolve(new Response('elsewhere'));
  },
}));

afterEach(() => {
  asked.length = 0;
});

/** Why the tasks and the priorities of a tracker at this address were not read. */
async function refusedAt(site: string): Promise<unknown[]> {
  const account = { site, email: makeEmail('me'), token: 'tok-1', projects: ['AC'] };
  const connected = { site, projects: account.projects };
  const own = { cache: new JiraCache(folder()), lasting: null, shape: USUAL_SHAPE };
  const places = { ...own, connected, page: '42' };
  const [tasks, priorities] = trackerSources(account, places, 'UTC');
  assert.ok(priorities !== null);
  const told = await Promise.allSettled([tasks.pull(), priorities.read()]);
  return [...told.map(({ status }) => status), await tasks.pullState()];
}

test('a tracker whose address is inside, or not over https, is asked nothing: neither its tasks nor its priorities', async () => {
  const told = await Promise.all(['https://127.0.0.1', 'https://10.0.0.5', 'http://acme.example'].map(refusedAt));
  const refused = ['rejected', 'rejected', { source: 'Jira', failure: 'missing' }];
  assert.deepEqual([told, asked], [[refused, refused, refused], []]);
});

test('a tracker that sends a request on to another address is not followed there', async () => {
  await assert.rejects(trackerSend(makeRequest('https://acme.example/rest')), {
    name: 'TypeError',
    message: 'unexpected redirect',
  });
  assert.deepEqual(asked, ['https://acme.example/rest']);
});
