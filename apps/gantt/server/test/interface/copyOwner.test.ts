// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who updates a copy over HTTP: on a server its owner alone, the owner of its first workspace, starts an update, asks
 * for new releases and changes the channel; on its own machine whoever may edit the settings of the workspace they are
 * in does, whichever it is.
 *
 * @remarks
 * The copy is the one Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first workspace, Lee owns
 * Lumen Works and Ola is in neither.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { makeApp } from '../../src/interface/http.ts';
import { posted } from '../authorizing.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MACHINE, makeAcme, sharedCopy } from '../sharedCopy.ts';
import { FakeReleases, RUNNING } from '../updating.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof sharedCopy>>;

/** The three requests that change the copy's updates, by this person: an update started, releases asked, Edge chosen. */
async function updating({ send }: Copy, who: Parameters<Copy['send']>[0]): Promise<[number, unknown][]> {
  return [
    await send(who, ['POST', '/api/updates'], { version: '1.5.0' }),
    await send(who, ['POST', '/api/updates/check']),
    await send(who, ['PUT', '/api/updates/channel'], { channel: 'edge' }),
  ];
}

/** What the three requests change: the updates started, the times releases were asked for, and the channel chosen. */
function changed({ updater, releases, channels }: Copy): [readonly string[], number, string | null] {
  return [[...updater.started], releases.checked, channels.chosen?.channel ?? null];
}

/** The answers to the three requests by one who is not the owner of a copy on a server. */
const REFUSED = [
  [403, { error: 'Only the owner of this copy starts an update' }],
  [403, { error: 'Only the owner of this copy asks for new releases' }],
  [403, { error: 'Only the owner of this copy changes the update channel' }],
];

for (const [who, name] of [
  ['the owner of another workspace', 'lee'],
  ['an administrator of the first workspace', 'omar'],
  ['a member of the first workspace', 'dana'],
] as const) {
  test(`on a server ${who} starts no update, asks for no releases and changes no channel`, async () => {
    const copy = await sharedCopy();
    assert.deepEqual([await updating(copy, name), changed(copy)], [REFUSED, [[], 0, null]]);
  });
}

test('on a server the first workspace’s owner starts an update, asks for releases and changes the channel', async () => {
  const copy = await sharedCopy();
  const answers = await updating(copy, 'nadia');
  assert.deepEqual(
    [answers.map(([status]) => status), changed(copy)],
    [
      [202, 200, 200],
      [['1.5.0'], 1, 'edge'],
    ],
  );
});

test('once the store gives the first workspace another owner, the one before is refused and the new one is not', async () => {
  const copy = await sharedCopy();
  copy.store.kept = makeAcme('omar');
  const before = [await updating(copy, 'nadia'), changed(copy)];
  const answers = await updating(copy, 'omar');
  assert.deepEqual(before, [REFUSED, [[], 0, null]]);
  assert.deepEqual(
    [answers.map(([status]) => status), changed(copy)],
    [
      [202, 200, 200],
      [['1.5.0'], 1, 'edge'],
    ],
  );
});

test('on a server the updates are read by the first workspace’s administrator as by its owner', async () => {
  const { send } = await sharedCopy();
  const answers = [
    await send('omar', ['GET', '/api/updates']),
    await send('nadia', ['GET', '/api/updates']),
    await send('lee', ['GET', '/api/updates']),
  ];
  assert.deepEqual(
    answers.map(([status]) => status),
    [200, 200, 403],
  );
  assert.deepEqual(answers[2], [403, { error: 'You are not in this workspace' }]);
});

for (const [who, name] of [
  ['the owner of the first workspace', 'nadia'],
  ['its administrator', 'omar'],
  ['the owner of another workspace', 'lee'],
] as const) {
  test(`on its own machine ${who} starts the copy’s update, asks for releases and changes the channel`, async () => {
    const copy = await sharedCopy(MACHINE);
    const answers = await updating(copy, name);
    assert.deepEqual(
      [answers.map(([status]) => status), changed(copy)],
      [
        [202, 200, 200],
        [['1.5.0'], 1, 'edge'],
      ],
    );
  });
}

for (const [who, name, why] of [
  ['one who may not edit the settings of the workspace they are in', 'dana', 'You may not edit the settings of this'],
  ['one who is in no workspace of the copy', 'ola', 'You are not in this'],
] as const) {
  test(`on its own machine ${who} is told so, and nothing changes`, async () => {
    const copy = await sharedCopy(MACHINE);
    const refused = Array.from({ length: 3 }, () => [403, { error: `${why} workspace` }]);
    assert.deepEqual([await updating(copy, name), changed(copy)], [refused, [[], 0, null]]);
  });
}

test('on its own machine the copy’s updates are read from any workspace of the copy, by those in it alone', async () => {
  const { send } = await sharedCopy(MACHINE);
  const read = (who: Parameters<typeof send>[0]) => send(who, ['GET', '/api/updates']);
  const [nadias, danas, lees, olas] = [await read('nadia'), await read('dana'), await read('lee'), await read('ola')];
  assert.equal(nadias[0], 200);
  assert.deepEqual([danas, lees], [nadias, nadias]);
  assert.deepEqual(olas, [403, { error: 'You are not in this workspace' }]);
});

test('on its own machine, where nobody signs in, a request that names nobody asks for new releases', async () => {
  const [root, releases] = [folder(), new FakeReleases()];
  const base = await services(root, new KeptReports());
  const served = { ...base, updates: new UpdateService(RUNNING, releases, null) };
  const app = makeApp(served, { static: root, hosts: new Set([MACHINE]) });
  const answer = await app.fetch(posted('/api/updates/check', {}));
  assert.deepEqual([answer.status, releases.checked], [200, 1]);
});
