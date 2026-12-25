// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Product versions ordered as SemVer 2.0.0 orders them: by number, not as text, a pre-release before its release,
 * build metadata ignored, and only plain `X.Y.Z` tags counted as releases.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { compareVersions, developmentOf, isNewer, isRelease, isVersion, newestRelease } from '../src/semver.ts';

/** The precedence list of the SemVer specification, on a 0.x core, oldest first. */
const ORDERED = [
  '0.9.0',
  '0.10.0-alpha',
  '0.10.0-alpha.1',
  '0.10.0-alpha.beta',
  '0.10.0-beta',
  '0.10.0-beta.2',
  '0.10.0-beta.11',
  '0.10.0-rc.1',
  '0.10.0',
  '0.10.1',
  '1.0.0',
  '1.2.0',
  '10.0.0',
] as const;

test('each version of the SemVer precedence list is older than the next one, and the next newer than it', () => {
  const pairs = ORDERED.slice(1).map((newer, i) => [ORDERED[i] ?? '', newer] as const);
  assert.deepEqual(
    pairs.map(([older, newer]) => [compareVersions(older, newer), compareVersions(newer, older)]),
    pairs.map(() => [-1, 1]),
  );
});

test('0.10.0 is newer than 0.9.0, which plain text order gets wrong', () => {
  assert.equal(isNewer('0.10.0', '0.9.0'), true);
  assert.equal(isNewer('0.9.0', '0.10.0'), false);
});

test('a version is not newer than itself, and build metadata does not count', () => {
  assert.equal(compareVersions('0.4.0+abc1234', '0.4.0+def5678'), 0);
  assert.equal(compareVersions('1.0.0-rc.1', '1.0.0-rc.1'), 0);
  assert.equal(isNewer('0.4.0', '0.4.0'), false);
});

test('a numeric pre-release identifier comes before a word', () => {
  assert.equal(compareVersions('1.0.0-1', '1.0.0-a'), -1);
  assert.equal(compareVersions('1.0.0-a', '1.0.0-1'), 1);
});

test('text that is not SemVer is never newer and cannot be compared', () => {
  assert.equal(isNewer('latest', '0.4.0'), false);
  assert.equal(isNewer('0.5.0', 'v0.4.0'), false);
  assert.throws(() => compareVersions('0.5', '0.4.0'), /not a SemVer version: '0.5'/u);
  assert.throws(() => compareVersions('0.4.0', '01.0.0'), /not a SemVer version: '01.0.0'/u);
});

test('SemVer versions are told from other text', () => {
  assert.deepEqual(['0.4.0', '1.0.0-rc.1', '0.4.0+abc', '0.4', 'v0.4.0', '0.04.0', 'latest'].map(isVersion), [
    true,
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
});

test('only a plain X.Y.Z tag is a release: no pre-release, build, updater or moving tag', () => {
  assert.deepEqual(['0.5.0', '0.5.0-updater', '0.5.0-rc.1', '0.5.0+abc', 'latest', 'sha-abc1234'].map(isRelease), [
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
});

test('the newest release of a tag list is found by number, skipping every tag that is not a release', () => {
  assert.equal(newestRelease(['0.9.0', 'latest', '0.10.0', '0.11.0-updater', '0.2.0', '1.0.0-rc.1']), '0.10.0');
  assert.equal(newestRelease(['latest', '0.5.0-updater']), null);
  assert.equal(newestRelease([]), null);
});

test('the code after a release is a pre-release of the next patch: newer than that release, older than the one it becomes', () => {
  assert.deepEqual(['0.13.2', '0.9.9', '1.0.0'].map(developmentOf), ['0.13.3-dev', '0.9.10-dev', '1.0.1-dev']);
  assert.deepEqual(
    [isNewer(developmentOf('0.13.2'), '0.13.2'), isNewer('0.13.3', developmentOf('0.13.2'))],
    [true, true],
  );
});

test.each(['0.13.3-dev', '0.13', 'latest', ''])('the code after what is no release has no version: %j', (text) => {
  assert.throws(() => developmentOf(text), new RangeError(`not a release's version: '${text}'`));
});
