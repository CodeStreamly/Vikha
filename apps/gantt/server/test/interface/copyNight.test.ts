// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switch of the copy's night updates over HTTP: one for the whole copy, whichever workspace it is turned from, read
 * the same from each of them and followed by the night job; the settings of a workspace turn nothing.
 *
 * @remarks
 * The copy is the one Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first workspace, Omar is
 * its administrator, Lee owns Lumen Works. Who may turn it is `copyOwner.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { KeptNightSwitch } from '../channelFakes.ts';
import { makeNight } from '../nightFakes.ts';
import { MACHINE, sharedCopy } from '../sharedCopy.ts';
import { buttonOf, FakeReleases, FakeUpdater, RUNNING } from '../updating.ts';

/** The copy these tests ask, and one of the people who ask it. */
type Copy = Awaited<ReturnType<typeof sharedCopy>>;
type Who = Parameters<Copy['send']>[0];

/** The night updates as an answer shows them. */
function night(isOn: boolean, isLocked = false): unknown {
  return { locked: isLocked, on: isOn, last: null, missed: null };
}

/** Turn the night updates of the copy. */
function turning({ send }: Copy, who: Who, body: unknown): ReturnType<Copy['send']> {
  return send(who, ['PUT', '/api/updates/night'], body);
}

/** Whether the copy's night updates are on, as each of these reads it. */
async function readBy({ send }: Copy, people: readonly Who[]): Promise<unknown[]> {
  const answers = await Promise.all(people.map((who) => send(who, ['GET', '/api/updates'])));
  return answers.map(([, body]) => body);
}

/** An answer to a read of the updates whose switch says this. */
const says = (isOn: boolean) => ({ updates: { night: night(isOn) } });

test('turned off from a workspace that is not the first, the copy stays as it is at night and every workspace says off', async () => {
  const copy = await sharedCopy(MACHINE);
  const { night: job, updater } = makeNight({ switches: copy.switches });
  const answer = await turning(copy, 'lee', { on: false });
  assert.deepEqual([answer, copy.switches.turned], [[200, { night: night(false) }], { isOn: false, by: 'lee' }]);
  assert.partialDeepStrictEqual(await readBy(copy, ['nadia', 'lee']), [says(false), says(false)]);
  assert.deepEqual([await job.tick(), updater.started], [null, []]);
});

test('turned on again from the first workspace, the copy updates at night and every workspace says on', async () => {
  const copy = await sharedCopy(MACHINE);
  const { night: job } = makeNight({ switches: copy.switches });
  await turning(copy, 'lee', { on: false });
  assert.deepEqual(await turning(copy, 'nadia', { on: true }), [200, { night: night(true) }]);
  assert.partialDeepStrictEqual(await readBy(copy, ['nadia', 'lee']), [says(true), says(true)]);
  assert.equal(await job.tick(), '1.6.0');
});

test('settings that name the switch are saved by whoever may save them, and turn nothing', async () => {
  const copy = await sharedCopy();
  const { night: job } = makeNight({ switches: copy.switches });
  const settings = { blockedLimit: 5, autoUpdate: false };
  const saves = [
    await copy.send('omar', ['PUT', '/api/settings'], { settings, version: null }),
    await copy.send('nadia', ['PUT', '/api/settings'], { settings, version: 1 }),
  ];
  assert.deepEqual(saves, [
    [200, { settings, version: 1 }],
    [200, { settings, version: 2 }],
  ]);
  assert.partialDeepStrictEqual(await readBy(copy, ['nadia']), [says(true)]);
  assert.equal(await job.tick(), '1.6.0');
});

test('a switch the copy’s own settings decide is not turned (422), and is shown as they say', async () => {
  const switches = new KeptNightSwitch(true);
  const button = buttonOf(new FakeUpdater(), { switches, isOnByCopy: false });
  const copy = await sharedCopy(MACHINE, { updates: new UpdateService(RUNNING, new FakeReleases(), button) });
  assert.deepEqual(await turning(copy, 'nadia', { on: true }), [
    422,
    { error: "this copy's .env sets VIKHA_AUTO_UPDATE=off, which Settings cannot change" },
  ]);
  assert.partialDeepStrictEqual(await readBy(copy, ['nadia']), [{ updates: { night: night(false, true) } }]);
});

test('a body that is not a turn of the switch is refused (400), whoever it names, and turns nothing', async () => {
  const copy = await sharedCopy();
  const answers = [
    await turning(copy, 'nadia', { on: 'off' }),
    await turning(copy, 'nadia', {}),
    await turning(copy, 'nadia', { on: false, by: 'Omar' }),
  ];
  assert.deepEqual([answers.map(([status]) => status), copy.switches.turned], [[400, 400, 400], null]);
  assert.partialDeepStrictEqual(answers[2]?.[1], {
    error: 'not a turn of the night updates the chart sends: Unrecognized key: "by"',
  });
});

test('a turn sent by nobody signed in is refused (401), on a server and on the copy’s own machine', async () => {
  const statuses = await Promise.all(
    [undefined, MACHINE].map(async (host = 'vikha.acme.example') => {
      const { app, switches } = await sharedCopy(host);
      const headers = { Host: host, 'Content-Type': 'application/json', 'Content-Length': '12' };
      const request = new Request(`https://${host}/api/updates/night`, {
        method: 'PUT',
        headers,
        body: '{"on":false}',
      });
      return [(await app.fetch(request)).status, switches.turned];
    }),
  );
  assert.deepEqual(statuses, [
    [401, null],
    [401, null],
  ]);
});
