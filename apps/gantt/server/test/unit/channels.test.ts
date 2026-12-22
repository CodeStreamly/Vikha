// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's update channel (#374): which channel it follows, when an edge build is newer than the one running, what
 * an update to an edge build or a release is checked against, and which edge build may go in at night.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  channelIn,
  channelOf,
  edgeNightTarget,
  edgeRefusal,
  edgeTag,
  isEdgeTag,
  isNewerBuild,
  type Build,
} from '../../src/domain/channels.ts';
import { IDLE } from '../../src/domain/updates.ts';
import { progressOf } from '../updating.ts';

/** The running build: 1.4.0 from abc1234, built on the first of December. */
const RUNNING: Build = { version: '1.4.0', build: 'abc1234', builtAt: '2026-12-01T10:00:00Z' };

/** A build later than the running one, of another commit, from the same product version; `over` changes some of it. */
function makeBuild(over: Partial<Build> = {}): Build {
  return { version: '1.4.0', build: 'def5678', builtAt: '2026-12-02T10:00:00Z', ...over };
}

test('AC5: the environment names the channel over the choice kept, and Stable is the channel without either', () => {
  assert.deepEqual(
    [channelOf('edge', 'stable'), channelOf('stable', 'edge'), channelOf(null, 'edge'), channelOf(null, null)],
    ['edge', 'stable', 'edge', 'stable'],
  );
  assert.deepEqual(['stable', 'edge', 'beta', ''].map(channelIn), ['stable', 'edge', null, null]);
});

test('an edge build is tagged by its short commit, and only such a tag is an edge build', () => {
  assert.equal(edgeTag('def5678'), 'edge-def5678');
  assert.deepEqual(['edge-def5678', 'edge', 'edge-XYZ1234', 'edge-abc', '1.5.0', 'edge-def5678-night'].map(isEdgeTag), [
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
});

test('AC3: an edge build is newer only when it is another commit, built later, from a product version not older', () => {
  const newer = (over: Partial<Build>, running: Build = RUNNING): boolean => isNewerBuild(makeBuild(over), running);
  assert.deepEqual(
    [
      newer({}),
      newer({ version: '1.5.0' }),
      newer({ build: 'abc1234' }),
      newer({ build: '' }),
      newer({ builtAt: '2026-11-30T10:00:00Z' }),
      newer({ builtAt: RUNNING.builtAt }),
      newer({ version: '1.3.0' }),
      newer({ builtAt: '' }),
      newer({}, { ...RUNNING, builtAt: '' }),
    ],
    [true, true, false, false, false, false, false, false, false],
  );
});

test('AC3: an update to an edge build is refused unless it is a published edge build newer than the running one', () => {
  const published = ['1.4.0', 'edge', 'edge-def5678', 'edge-abc1234'];
  const refusal = (tag: string, target: Build | null = makeBuild()): string | null =>
    edgeRefusal({ tag, target, running: RUNNING, published });
  assert.deepEqual(
    [
      refusal('edge-def5678'),
      refusal('edge-fed8765'),
      refusal('edge'),
      refusal('edge-def5678', null),
      refusal('edge-abc1234', makeBuild({ build: 'abc1234' })),
    ],
    [
      null,
      'edge-fed8765 is not a published edge build',
      'edge is not a published edge build',
      'edge-def5678 is not a published edge build',
      'edge-abc1234 is not newer than the running build abc1234',
    ],
  );
});

test('AC3: the night installs the edge build offered only when it is marked for the night and did not just fail', () => {
  const marked = ['edge', 'edge-def5678', 'edge-def5678-night'];
  const target = (offer: string | null, last = IDLE, published: readonly string[] = marked): string | null =>
    edgeNightTarget({ offer, running: '1.4.0', published, last });
  assert.deepEqual(
    [
      target('edge-def5678'),
      target(null),
      target('edge-def5678', IDLE, ['edge', 'edge-def5678']),
      target('edge-def5678', progressOf({ state: 'running', target: 'edge-def5678' })),
      target('edge-def5678', progressOf({ state: 'rolledBack', target: 'edge-def5678' })),
      target('edge-def5678', progressOf({ state: 'failed', target: 'edge-def5678' })),
      target('edge-def5678', progressOf({ state: 'failed', target: 'edge-abc1234' })),
      target('edge-def5678', progressOf({ state: 'done', target: 'edge-abc1234' })),
      target('edge-def5678', progressOf({ state: 'done', target: 'edge-def5678' })),
    ],
    ['edge-def5678', null, null, null, null, null, 'edge-def5678', 'edge-def5678', 'edge-def5678'],
  );
});
