// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switch of the copy's night updates, saved over HTTP: it is in the settings of the copy's first workspace, where on
 * a server the copy's owner alone turns it, while its administrator saves everything else there.
 *
 * @remarks
 * The copy is the one Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first workspace, Omar is
 * its administrator, Lee owns Lumen Works.
 */
import assert from 'node:assert/strict';
import type { Settings } from '@vikha/domain';
import { test } from 'vitest';
import { MACHINE, sharedCopy } from '../sharedCopy.ts';

/** The copy these tests ask, and one of the people who ask it. */
type Copy = Awaited<ReturnType<typeof sharedCopy>>;
type Who = Parameters<Copy['send']>[0];

/** The answer to one who may not turn the night updates on or off. */
const NOT_THE_SWITCH = [403, { error: 'Only the owner of this copy turns the night updates on or off' }];

/** Save these shared settings over this version of them. */
function saving({ send }: Copy, who: Who, settings: Settings, version: number | null): ReturnType<Copy['send']> {
  return send(who, ['PUT', '/api/settings'], { settings, version });
}

test('on a server an administrator of the first workspace turns the night updates neither off nor on', async () => {
  const copy = await sharedCopy();
  const off = await saving(copy, 'omar', { blockedLimit: 5, autoUpdate: false }, null);
  const none = await copy.settings.read();
  await saving(copy, 'nadia', { autoUpdate: false }, null);
  const on = [await saving(copy, 'omar', { autoUpdate: true }, 1), await saving(copy, 'omar', { blockedLimit: 5 }, 1)];
  assert.deepEqual([off, none, on], [NOT_THE_SWITCH, null, [NOT_THE_SWITCH, NOT_THE_SWITCH]]);
  assert.deepEqual(await copy.settings.read(), { settings: { autoUpdate: false }, version: 1 });
});

test('on a server an administrator saves the first workspace’s other settings, the switch left as it is', async () => {
  const copy = await sharedCopy();
  const on = await saving(copy, 'omar', { blockedLimit: 5, autoUpdate: true }, null);
  await saving(copy, 'nadia', { blockedLimit: 5, autoUpdate: false }, 1);
  const off = await saving(copy, 'omar', { blockedLimit: 7, autoUpdate: false }, 2);
  assert.deepEqual(
    [on, off],
    [
      [200, { settings: { blockedLimit: 5, autoUpdate: true }, version: 1 }],
      [200, { settings: { blockedLimit: 7, autoUpdate: false }, version: 3 }],
    ],
  );
});

test('an administrator’s save over a version kept no more is told so, whatever it says of the night updates', async () => {
  const copy = await sharedCopy();
  await saving(copy, 'nadia', { autoUpdate: false }, null);
  const answers = [
    await saving(copy, 'omar', { blockedLimit: 5 }, null),
    await saving(copy, 'omar', { blockedLimit: 5, autoUpdate: false }, 2),
  ];
  assert.deepEqual(
    [answers.map(([status]) => status), await copy.settings.read()],
    [[409, 409], { settings: { autoUpdate: false }, version: 1 }],
  );
});

test('the switch in another workspace’s settings is its owner’s, on a server too', async () => {
  const copy = await sharedCopy();
  assert.deepEqual(await saving(copy, 'lee', { autoUpdate: false }, null), [
    200,
    { settings: { autoUpdate: false }, version: 1 },
  ]);
  assert.equal(await copy.settings.read(), null);
});

test('on its own machine an administrator of the first workspace turns the night updates off', async () => {
  const copy = await sharedCopy(MACHINE);
  assert.deepEqual(await saving(copy, 'omar', { autoUpdate: false }, null), [
    200,
    { settings: { autoUpdate: false }, version: 1 },
  ]);
});
