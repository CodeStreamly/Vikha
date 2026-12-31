// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why a pull failed, told from the site's answer and kept in the cache beside when it was last pulled (#128), over a
 * fake network.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { failureOf } from '../../src/infrastructure/atlassian/failure.ts';
import { JiraApi } from '../../src/infrastructure/atlassian/jira.ts';
import { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import { HttpStatusError, LongAnswerError, type HttpAnswer } from '../../src/infrastructure/http.ts';
import { publicOnly } from '../../src/infrastructure/publicAddress.ts';
import { makeEmail } from '../factories.ts';
import { answer, RecordedWaits } from '../http.ts';
import { withOneProject } from '../jiraSite.ts';

/** A mirror in this folder of a site that gives this answer to everything. */
function mirrorIn(folder: string, given: () => Promise<HttpAnswer>): JiraMirror {
  const signedIn = { site: 'https://acme.example', email: makeEmail('me'), token: 'tok-1' };
  const api = new JiraApi({ ...signedIn, send: withOneProject(given), waiting: new RecordedWaits() }, ['AC']);
  return new JiraMirror(api, new JiraCache(folder), () => '2026-12-03T19:40');
}

/** A new cache folder. */
function cacheFolder(): string {
  return mkdtempSync(join(tmpdir(), 'vikha-cache-'));
}

/** A project with nothing in it. */
const EMPTY = (): Promise<HttpAnswer> => Promise.resolve(answer({ issues: [], isLast: true }));

/** The error a request refused before it is sent throws. */
async function refusedAddress(): Promise<unknown> {
  const send = publicOnly(EMPTY);
  return send({ method: 'GET', url: 'https://127.0.0.1/', timeout: 1 }).catch((error: unknown) => error);
}

test('AC2: a failed pull is kept with the last time, read again after a restart, and gone once a pull works', async () => {
  const folder = cacheFolder();
  await mirrorIn(folder, EMPTY).pull();
  await assert.rejects(mirrorIn(folder, () => Promise.resolve(answer('who?', 401))).pull(), HttpStatusError);
  const restarted = mirrorIn(folder, EMPTY);
  const failed = [await restarted.pullState(), await restarted.pulledAt()];
  await restarted.pull();
  assert.deepEqual(
    [failed, await restarted.pullState()],
    [[{ source: 'Jira', failure: 'signIn' }, '2026-12-03T19:40'], { source: 'Jira', failure: null }],
  );
});

test('AC2: what is kept of a failure is its kind alone: no address, no token, no words of the site', async () => {
  const folder = cacheFolder();
  await assert.rejects(mirrorIn(folder, () => Promise.resolve(answer('Dana is out', 403))).pull(), HttpStatusError);
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8')), { failure: 'access' });
});

test('AC2: an answer of the site is a kind of failure by its status', () => {
  const statuses = [400, 401, 403, 404, 418, 429, 499, 500, 503];
  assert.deepEqual(
    statuses.map((status) => failureOf(new HttpStatusError(status, 'https://acme.example'))),
    ['missing', 'signIn', 'access', 'missing', 'other', 'busy', 'other', 'silent', 'silent'],
  );
});

test('AC2: no answer, an answer that cannot be read and an address refused are kinds; anything else is the general one', async () => {
  const unread = mirrorIn(cacheFolder(), () => Promise.resolve(answer('<html>')));
  await assert.rejects(unread.pull(), SyntaxError);
  const misshapen = mirrorIn(cacheFolder(), () => Promise.resolve(answer({ issues: 'none' })));
  await assert.rejects(misshapen.pull(), { name: 'ZodError' });
  assert.deepEqual(
    [
      failureOf(Object.assign(new Error('timed out'), { name: 'TimeoutError' })),
      failureOf(new TypeError('fetch failed', { cause: new Error('ECONNREFUSED') })),
      failureOf(await refusedAddress()),
      failureOf(Object.assign(new Error('getaddrinfo ENOTFOUND x'), { code: 'ENOTFOUND' })),
      failureOf(Object.assign(new Error('getaddrinfo EAI_AGAIN x'), { code: 'EAI_AGAIN' })),
      (await unread.pullState())?.failure,
      (await misshapen.pullState())?.failure,
      failureOf(new LongAnswerError('too long')),
      failureOf(new TypeError('x is not a function')),
      failureOf(new Error('ENOSPC', { cause: new Error('disk') })),
      failureOf('plain'),
    ],
    [
      ...['silent', 'silent', 'missing', 'missing', 'silent'],
      ...['unreadable', 'unreadable', 'unreadable', 'other', 'other', 'other'],
    ],
  );
});

test('AC5: a cache with no account to pull with says nothing of pulls', async () => {
  assert.equal(await new NoCredentials(new JiraCache(cacheFolder())).pullState(), null);
});
