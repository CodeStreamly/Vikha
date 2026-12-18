// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The registry's releases: an anonymous pull token, then the tag list page by page as the `Link` header leads, every
 * failure a readable reason; and the list kept five minutes, a failure a minute (a fake sender, never the network).
 *
 * @remarks
 * The answers have the shapes GHCR gave on 12 Dec 2026 for a public image (token, tags with a `Link` to the next
 * page) and for a private one (401 `UNAUTHORIZED` to the token request), with invented tags; and on 17 Dec 2026 for a
 * release's index (two platforms' images, each with an attestation of `os` unknown) and a platform's manifest, with
 * invented digests. The config blob was answered 307 to storage, which the sandbox could not reach: its `created` is
 * image-spec's (config.md).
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

/** A release's index as GHCR answers it: amd64 and arm64, each followed by its attestation. */
function indexOf(): HttpAnswer {
  const image = (digest: string, architecture: string) => ({ digest, platform: { architecture, os: 'linux' } });
  const attestation = (digest: string) => ({ digest, platform: { architecture: 'unknown', os: 'unknown' } });
  return answer({
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [
      attestation('sha256:a0'),
      image('sha256:a1', 'amd64'),
      attestation('sha256:a2'),
      image('sha256:b1', 'arm64'),
    ],
  });
}

/** A platform's image manifest naming its config. */
function manifestOf(config: string): HttpAnswer {
  return answer({
    schemaVersion: 2,
    config: { mediaType: 'application/vnd.oci.image.config.v1+json', digest: config },
  });
}

test("when a release came out is its first platform's image's created time, read index, manifest, then config", async () => {
  const [send, asked] = sender(
    answer({ token: 't' }),
    indexOf(),
    manifestOf('sha256:c1'),
    answer({ created: '2026-12-16T19:40:12.5Z', architecture: 'amd64' }),
  );
  assert.equal(await new RegistryReleases(IMAGE, send).createdAt('0.8.0'), '2026-12-16T19:40:12.5Z');
  assert.deepEqual(
    asked.slice(1).map((request) => [request.url, request.headers?.['Accept']]),
    [
      [
        'https://registry.example/v2/acme/vikha/manifests/0.8.0',
        'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, ' +
          'application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json',
      ],
      [
        'https://registry.example/v2/acme/vikha/manifests/sha256:a1',
        'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, ' +
          'application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json',
      ],
      ['https://registry.example/v2/acme/vikha/blobs/sha256:c1', 'application/json'],
    ],
  );
});

test('a tag naming one image is read without an index, and an image or config that says no time gives none', async () => {
  const single = sender(answer({ token: 't' }), manifestOf('sha256:c1'), answer({ created: '2026-12-16T19:40:12Z' }));
  const silent = sender(answer({ token: 't' }), manifestOf('sha256:c1'), answer({ architecture: 'amd64' }));
  const attestations = sender(answer({ token: 't' }), answer({ manifests: [{ digest: 'sha256:a0' }] }), answer({}));
  assert.deepEqual(
    [
      await new RegistryReleases(IMAGE, single[0]).createdAt('0.8.0'),
      await new RegistryReleases(IMAGE, silent[0]).createdAt('0.8.0'),
      await new RegistryReleases(IMAGE, attestations[0]).createdAt('0.8.0'),
    ],
    ['2026-12-16T19:40:12Z', null, null],
  );
});

test('a release the registry does not have is said in words', async () => {
  const [send] = sender(answer({ token: 't' }), answer({ errors: [{ code: 'MANIFEST_UNKNOWN' }] }, 404));
  await assert.rejects(
    new RegistryReleases(IMAGE, send).createdAt('9.9.9'),
    /the registry has no image registry\.example\/acme\/vikha/u,
  );
});

test('a check asks the releases past the kept answer, and what it read is kept for the reads after it', async () => {
  let now = 0;
  const feed = new FakeReleases();
  const cached = new CachedReleases(feed, () => now);
  await cached.versions();
  const checked = await cached.checkNow();
  now += 1;
  await cached.versions();
  const failing = new CachedReleases(new FakeReleases(new Error('down')), () => now);
  await assert.rejects(failing.checkNow(), /down/u);
  assert.deepEqual([checked.length, feed.asked, feed.checked], [7, 1, 1]);
});
