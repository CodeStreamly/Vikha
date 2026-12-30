// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who updates a copy over HTTP: on a server its owner alone, the owner of its first workspace, starts an update, asks
 * for new releases, changes the channel and turns the night updates; on its own machine whoever may edit the settings of
 * the workspace they are in does, whichever it is.
 *
 * @remarks
 * The copy is the one Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first workspace, Lee owns
 * Lumen Works and Ola is in neither.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { UpdateService } from '../../src/application/updates.ts';
import { makeApp } from '../../src/interface/http.ts';
import { posted } from '../authorizing.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MACHINE, makeAcme, sharedCopy } from '../sharedCopy.ts';
import { FakeReleases, RUNNING } from '../updating.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof sharedCopy>>;

/** What came of the four requests that change the copy's updates. */
interface Outcome {
  readonly answers: readonly (readonly [number, unknown])[];
  /** The updates started till now, the times releases were asked for, the channel chosen and the switch as turned. */
  readonly changed: readonly [readonly string[], number, string | null, boolean | null];
}

/**
 * What comes of the four requests by this person: an update started, releases asked for, Edge chosen, the night updates
 * turned off.
 */
async function updating(
  { send, updater, releases, channels, switches }: Copy,
  who: Parameters<Copy['send']>[0],
): Promise<Outcome> {
  const answers = [
    await send(who, ['POST', '/api/updates'], { version: '1.5.0' }),
    await send(who, ['POST', '/api/updates/check']),
    await send(who, ['PUT', '/api/updates/channel'], { channel: 'edge' }),
    await send(who, ['PUT', '/api/updates/night'], { on: false }),
  ];
  const chosen = [channels.chosen?.channel ?? null, switches.turned?.isOn ?? null] as const;
  return { answers, changed: [[...updater.started], releases.checked, ...chosen] };
}

/** The four answers' statuses, with what the requests changed. */
function told({ answers, changed }: Outcome): unknown[] {
  return [answers.map(([status]) => status), changed];
}

/** What {@link told} says of one who may: each request done, 1.5.0 started, releases asked for once, Edge chosen, nights off. */
const UPDATED = [
  [202, 200, 200, 200],
  [['1.5.0'], 1, 'edge', false],
];

/** What the requests change when each is refused. */
const NOTHING = [[], 0, null, null];

/** The answers to the four requests by one who is not the owner of a copy on a server. */
const REFUSED = [
  [403, { error: 'Only the owner of this copy starts an update' }],
  [403, { error: 'Only the owner of this copy asks for new releases' }],
  [403, { error: 'Only the owner of this copy changes the update channel' }],
  [403, { error: 'Only the owner of this copy turns the night updates on or off' }],
];

for (const [who, name] of [
  ['the owner of another workspace', 'lee'],
  ['an administrator of the first workspace', 'omar'],
  ['a member of the first workspace', 'dana'],
] as const) {
  test(`on a server ${who} starts no update, asks for no releases, changes no channel and turns no night updates`, async () => {
    assert.deepEqual(await updating(await sharedCopy(), name), { answers: REFUSED, changed: NOTHING });
  });
}

test('on a server the first workspace’s owner starts an update, asks for releases, changes the channel and turns the night updates', async () => {
  assert.deepEqual(told(await updating(await sharedCopy(), 'nadia')), UPDATED);
});

test('once the store gives the first workspace another owner, the one before is refused and the new one is not', async () => {
  const copy = await sharedCopy();
  copy.store.kept = makeAcme('omar');
  const [before, now] = [await updating(copy, 'nadia'), await updating(copy, 'omar')];
  assert.deepEqual(before, { answers: REFUSED, changed: NOTHING });
  assert.deepEqual(told(now), UPDATED);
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
  test(`on its own machine ${who} starts the copy’s update, asks for releases, changes the channel and turns the nights`, async () => {
    assert.deepEqual(told(await updating(await sharedCopy(MACHINE), name)), UPDATED);
  });
}

for (const [who, name, why] of [
  ['one who may not edit the settings of the workspace they are in', 'dana', 'You may not edit the settings of this'],
  ['one who is in no workspace of the copy', 'ola', 'You are not in this'],
] as const) {
  test(`on its own machine ${who} is told so, and nothing changes`, async () => {
    const refused = Array.from({ length: 4 }, () => [403, { error: `${why} workspace` }]);
    assert.deepEqual(await updating(await sharedCopy(MACHINE), name), { answers: refused, changed: NOTHING });
  });
}

/** When the store of the tests keeps a choice of the channel. */
const CHOSEN_AT = '2026-12-20T15:00:00Z';

/** Who chose the channel and when, as this person reads the copy's updates. */
async function chosenBy({ send }: Copy, who: Parameters<Copy['send']>[0]): Promise<unknown> {
  const [, body] = await send(who, ['GET', '/api/updates']);
  const { updates } = z.object({ updates: z.object({ channel: z.unknown() }) }).parse(body);
  return updates.channel;
}

test('who chose the channel, and when, is told only to one who may choose it', async () => {
  const [server, machine] = [await sharedCopy(), await sharedCopy(MACHINE)];
  await server.send('nadia', ['PUT', '/api/updates/channel'], { channel: 'edge' });
  await machine.send('lee', ['PUT', '/api/updates/channel'], { channel: 'edge' });
  const told = (by: string | null, at: string | null): unknown => ({ value: 'edge', locked: false, by, at });
  assert.deepEqual(
    [await chosenBy(server, 'nadia'), await chosenBy(server, 'omar'), await chosenBy(server, 'dana')],
    [told('nadia', CHOSEN_AT), told(null, null), told(null, null)],
  );
  assert.deepEqual(
    [await chosenBy(machine, 'nadia'), await chosenBy(machine, 'omar'), await chosenBy(machine, 'dana')],
    [told('lee', CHOSEN_AT), told('lee', CHOSEN_AT), told(null, null)],
  );
});

test('on its own machine the copy’s updates are read from any workspace, by those in it alone', async () => {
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
