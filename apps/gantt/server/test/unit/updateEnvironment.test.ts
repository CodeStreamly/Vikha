// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a running copy says of its build and its updates (#374): an image by what was built into it, the development
 * copy by the checkout it runs, whatever its image says; the channel and the night switch, each unset when the
 * environment says nothing, and a word it does not know refused.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { developmentOf, LAST_RELEASE } from '@vikha/domain';
import { test } from 'vitest';
import { channelBy, imageBuild, nightSwitchBy, runningBuild } from '../../src/updateEnvironment.ts';

/** The commits a checkout went through, oldest first. */
const [BEFORE, FIRST, SECOND] = ['0'.repeat(40), '1a2b3c4d'.repeat(5), '9f8e7d6c'.repeat(5)] as const;

/** A file of its own folder that holds this text. */
function fileOf(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'vikha-build-')), 'file');
  writeFileSync(file, text);
  return file;
}

/** A line of git's log of the checkout: it moved from one commit to another. */
function makeMove(from: string, to: string): string {
  return `${from} ${to} Dana <dana@acme.example> 1766600000 +0200\tcommit: ${from}\n`;
}

/** An image's environment, its version file, and when the copy started. */
function makeImage(): { readonly env: Record<string, string>; readonly versionFile: string; readonly started: Date } {
  return {
    env: { VIKHA_BUILD: 'abc1234', VIKHA_BUILT_AT: '2026-12-20T15:30:00Z' },
    versionFile: fileOf('0.5.0\n'),
    started: new Date('2026-12-25T14:00:00Z'),
  };
}

test('a copy run from an image is the version, the commit and the moment built into it, the last two empty outside one', () => {
  const { env, ...at } = makeImage();
  const built = { version: '0.5.0', build: 'abc1234', builtAt: '2026-12-20T15:30:00Z' };
  const outside = { version: '0.5.0', build: '', builtAt: '' };
  assert.deepEqual(
    [imageBuild(env, at.versionFile), runningBuild(env, at), imageBuild({}, at.versionFile)],
    [built, built, outside],
  );
});

test('the development copy is the version after the last release, the commit its checkout is at, and the moment its code was loaded', () => {
  const { env, ...at } = makeImage();
  const log = fileOf(makeMove(BEFORE, FIRST) + makeMove(FIRST, SECOND));
  assert.deepEqual(runningBuild({ ...env, VIKHA_CHECKOUT_LOG: log }, at), {
    version: developmentOf(LAST_RELEASE),
    build: '9f8e7d6c',
    builtAt: '2026-12-25T14:00:00.000Z',
  });
});

test.each(['', 'a line of no commit\n', `${makeMove(BEFORE, FIRST)}cut`, `x${makeMove(BEFORE, FIRST)}`])(
  'a log of the checkout that ends in no commit stops the start: %j',
  (text) => {
    const { env, ...at } = makeImage();
    const log = fileOf(text);
    assert.throws(
      () => runningBuild({ ...env, VIKHA_CHECKOUT_LOG: log }, at),
      new RangeError(`${log} ends in no commit of the checkout`),
    );
  },
);

test('AC5: the environment names the channel, none when unset or empty, and an unknown one is refused', () => {
  assert.deepEqual([{ VIKHA_CHANNEL: 'edge' }, { VIKHA_CHANNEL: 'stable' }, { VIKHA_CHANNEL: '' }, {}].map(channelBy), [
    'edge',
    'stable',
    null,
    null,
  ]);
  assert.throws(
    () => channelBy({ VIKHA_CHANNEL: 'nightly' }),
    /^RangeError: VIKHA_CHANNEL is stable or edge, not nightly$/u,
  );
});

test('the environment switches the night updates on or off, neither when unset, and an unknown word is refused', () => {
  assert.deepEqual([{ VIKHA_AUTO_UPDATE: 'on' }, { VIKHA_AUTO_UPDATE: 'off' }, {}].map(nightSwitchBy), [
    true,
    false,
    null,
  ]);
  assert.throws(
    () => nightSwitchBy({ VIKHA_AUTO_UPDATE: 'sometimes' }),
    /^RangeError: VIKHA_AUTO_UPDATE is on or off, not sometimes$/u,
  );
});
