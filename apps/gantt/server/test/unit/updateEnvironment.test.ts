// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the copy's environment says of its updates (#374): the build's moment, the channel and the night switch, each
 * unset when it says nothing, and a word it does not know refused.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { builtAtOf, channelBy, nightSwitchBy } from '../../src/updateEnvironment.ts';

test('the environment says when the running build was made, and nothing outside an image', () => {
  assert.deepEqual(
    [builtAtOf({ VIKHA_BUILT_AT: '2026-12-20T15:30:00Z' }), builtAtOf({})],
    ['2026-12-20T15:30:00Z', ''],
  );
});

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
