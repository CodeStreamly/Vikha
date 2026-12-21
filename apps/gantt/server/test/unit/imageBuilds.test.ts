// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The builds the registry publishes (#374): what a tag's image says of its build (the version label
 * `<version>+<commit>` and `VIKHA_BUILT_AT` in its environment, as apps/gantt/Dockerfile writes them), none for a tag
 * not published, and each tag's answer kept a minute (a fake sender, never the network).
 *
 * @remarks
 * The config's shape is image-spec's (config.md: `config.Env` as `NAME=value` lines, `config.Labels`), with an
 * invented build; the token, tag list and manifest answers have the shapes registry.test.ts records.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { BuildFeed } from '../../src/application/ports.ts';
import type { Build } from '../../src/domain/channels.ts';
import { BUILD_KEPT_MS, buildIn, CachedBuilds, IMAGE_CONFIG } from '../../src/infrastructure/imageBuilds.ts';
import { RegistryReleases } from '../../src/infrastructure/registry.ts';
import { answer, answersInTurn } from '../http.ts';

/** The image of the tests. */
const IMAGE = { registry: 'https://registry.example', repository: 'acme/vikha' };

/** An image config as the Dockerfile builds it: the version label and the moment in the environment. */
function makeImageConfig(label: string | null, builtAt: string | null): unknown {
  const env = ['PATH=/usr/bin', ...(builtAt === null ? [] : [`VIKHA_BUILT_AT=${builtAt}`]), 'NODE_ENV=production'];
  const labels = label === null ? null : { 'org.opencontainers.image.version': label };
  return { created: '2026-12-20T15:31:02Z', config: { Env: env, Labels: labels } };
}

test("AC3: a tag's build is its image's version label and build moment, read tags, manifest, then config", async () => {
  const [send, asked] = answersInTurn(
    answer({ token: 't' }),
    answer({ name: 'acme/vikha', tags: ['0.9.0', 'edge', 'edge-def5678'] }),
    answer({ token: 't' }),
    answer({ schemaVersion: 2, config: { digest: 'sha256:c1' } }),
    answer(makeImageConfig('0.9.0+def5678', '2026-12-20T15:30:00Z')),
  );
  assert.deepEqual(await new RegistryReleases(IMAGE, send).build('edge'), {
    version: '0.9.0',
    build: 'def5678',
    builtAt: '2026-12-20T15:30:00Z',
  });
  assert.deepEqual(
    asked.slice(3).map((request) => request.url),
    ['https://registry.example/v2/acme/vikha/manifests/edge', 'https://registry.example/v2/acme/vikha/blobs/sha256:c1'],
  );
});

test('a tag that is not published has no build, and the registry is not asked for its image', async () => {
  const [send, asked] = answersInTurn(answer({ token: 't' }), answer({ name: 'acme/vikha', tags: ['0.9.0'] }));
  assert.equal(await new RegistryReleases(IMAGE, send).build('edge'), null);
  assert.equal(asked.length, 2);
});

test('an image that does not say its version, commit or moment says no build', () => {
  const builds = [
    makeImageConfig('0.9.0+def5678', '2026-12-20T15:30:00Z'),
    makeImageConfig(null, '2026-12-20T15:30:00Z'),
    makeImageConfig('0.9.0', '2026-12-20T15:30:00Z'),
    makeImageConfig('0.9.0+', '2026-12-20T15:30:00Z'),
    makeImageConfig('+def5678', '2026-12-20T15:30:00Z'),
    makeImageConfig('0.9.0+def5678', null),
    makeImageConfig('0.9.0+def5678', ''),
    {},
  ].map((config) => buildIn(IMAGE_CONFIG.parse(config)));
  assert.deepEqual(
    builds.map((build) => build?.build ?? null),
    ['def5678', null, null, null, null, null, null, null],
  );
});

/** A feed of builds answering from a table, counting each ask. */
class CountedBuilds implements BuildFeed {
  asked = 0;

  /** The build of the tag: `edge` names def5678, any other tag none. */
  build(tag: string): Promise<Build | null> {
    this.asked += 1;
    const edge = { version: '0.9.0', build: 'def5678', builtAt: '2026-12-20T15:30:00Z' };
    return Promise.resolve(tag === 'edge' ? edge : null);
  }
}

test("a tag's build is asked again after a minute, so a new edge build reaches Settings soon", async () => {
  let now = 0;
  const feed = new CountedBuilds();
  const cached = new CachedBuilds(feed, () => now);
  await cached.build('edge');
  now += BUILD_KEPT_MS - 1;
  const kept = await cached.build('edge');
  await cached.build('0.9.0');
  now += 1;
  await cached.build('edge');
  assert.deepEqual([kept?.build, feed.asked], ['def5678', 3]);
});
