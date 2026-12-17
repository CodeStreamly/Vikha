// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The registry's releases: an anonymous pull token, then the tag list page by page as the `Link` header leads, every
 * failure a readable reason; and the list kept five minutes, a failure a minute (a fake sender, never the network).
 *
 * @remarks
 * The answers have the shapes GHCR gave on 12 Dec 2026 for a public image (token, tags with a `Link` to the next
 * page) and for a private one (401 `UNAUTHORIZED` to the token request), with invented tags.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { CachedReleases, KEPT, nextPage, RegistryReleases } from '../../src/infrastructure/registry.ts';
import { answer } from '../http.ts';
import { FakeReleases } from '../updating.ts';

/** The image of the tests. */
const IMAGE = { registry: 'https://registry.example', repository: 'acme/vikha' };

/** A sender giving these answers in turn (a thrown error for an Error) and keeping what it was asked. */
function sender(
  ...given: (HttpAnswer | Error)[]
): readonly [(request: HttpRequest) => Promise<HttpAnswer>, HttpRequest[]] {
  const asked: HttpRequest[] = [];
  const send = (request: HttpRequest): Promise<HttpAnswer> => {
    asked.push(request);
    const next = given.shift() ?? answer({}, 599);
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return [send, asked];
}

test('the tags are read with an anonymous token, page after page while the Link header leads on', async () => {
  const link = '</v2/acme/vikha/tags/list?last=0.2.0&n=1000>; rel="next"';
  const [send, asked] = sender(
    answer({ token: 'anonymous-token' }),
    answer({ name: 'acme/vikha', tags: ['0.1.0', '0.2.0'] }, 200, { Link: link }),
    answer({ name: 'acme/vikha', tags: ['0.3.0', 'latest'] }),
  );
  assert.deepEqual(await new RegistryReleases(IMAGE, send).versions(), ['0.1.0', '0.2.0', '0.3.0', 'latest']);
  assert.deepEqual(
    asked.map((request) => [request.url, request.headers?.['Authorization'] ?? null, request.timeout]),
    [
      ['https://registry.example/token?scope=repository%3Aacme%2Fvikha%3Apull&service=registry.example', null, 10],
      ['https://registry.example/v2/acme/vikha/tags/list?n=1000', 'Bearer anonymous-token', 10],
      ['https://registry.example/v2/acme/vikha/tags/list?last=0.2.0&n=1000', 'Bearer anonymous-token', 10],
    ],
  );
});

test('an image with no tags yet has no releases', async () => {
  const [send] = sender(answer({ token: 't' }), answer({ name: 'acme/vikha', tags: null }));
  assert.deepEqual(await new RegistryReleases(IMAGE, send).versions(), []);
});

test('a private image, a missing one and a failing registry each say so in words', async () => {
  const unauthorized = answer({ errors: [{ code: 'UNAUTHORIZED', message: 'authentication required' }] }, 401);
  const cases: [HttpAnswer[], string][] = [
    [[unauthorized], 'the registry does not let anyone read registry.example/acme/vikha: the image is not public'],
    [[answer({ token: 't' }), answer({}, 403)], 'the registry does not let anyone read registry.example/acme/vikha'],
    [[answer({ token: 't' }), answer({}, 404)], 'the registry has no image registry.example/acme/vikha'],
    [[answer({ token: 't' }), answer('busy', 503)], 'the registry answered HTTP 503 for registry.example/acme/vikha'],
  ];
  const said: string[] = [];
  for (const [answers] of cases) {
    said.push(
      await new RegistryReleases(IMAGE, sender(...answers)[0]).versions().then(
        () => 'read',
        (error: unknown) => (error instanceof Error ? error.message : 'not an error'),
      ),
    );
  }
  assert.deepEqual(
    said.map((message, index) => message.startsWith(cases[index]?.[1] ?? '\u0000')),
    [true, true, true, true],
  );
});

test('a registry that cannot be reached is said with what went wrong', async () => {
  const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  await assert.rejects(
    new RegistryReleases(IMAGE, sender(timeout)[0]).versions(),
    /^Error: the registry of registry.example\/acme\/vikha could not be reached \(TimeoutError\)$/u,
  );
  await assert.rejects(
    new RegistryReleases(IMAGE, sender(new TypeError('fetch failed'))[0]).versions(),
    /could not be reached \(TypeError\)$/u,
  );
});

test('the next page is read from a Link header, and none without one', () => {
  assert.equal(nextPage('</v2/a/b/tags/list?last=x&n=5>; rel="next"'), '/v2/a/b/tags/list?last=x&n=5');
  assert.equal(nextPage('</v2/a/b/tags/list?last=x&n=5>; rel=next'), '/v2/a/b/tags/list?last=x&n=5');
  assert.equal(nextPage(null), null);
  assert.equal(nextPage('</v2/a>; rel="prev"'), null);
});

test('the list is asked again after five minutes, so a new release reaches Settings, and a failure after a minute', async () => {
  let now = 1_000_000;
  const feed = new FakeReleases();
  const cached = new CachedReleases(feed, () => now);
  await cached.versions();
  now += 5 * 60 * 1000 - 1;
  await cached.versions();
  assert.equal(feed.asked, 1);
  now += 1;
  await cached.versions();
  assert.equal(feed.asked, 2);
  const failing = new FakeReleases(new Error('down'));
  const kept = new CachedReleases(failing, () => now);
  await assert.rejects(kept.versions(), /down/u);
  await assert.rejects(kept.versions(), /down/u);
  now += KEPT.failed;
  await assert.rejects(kept.versions(), /down/u);
  assert.equal(failing.asked, 2);
});
