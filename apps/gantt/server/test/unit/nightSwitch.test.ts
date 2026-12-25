// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switch of the copy's night updates through its use case: on before anyone turns it, then as last turned with who
 * turned it kept, decided by the copy's environment when that says, and said to be unknown when it cannot be read.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { KeptNightSwitch } from '../channelFakes.ts';
import { buttonOf, FakeReleases, FakeUpdater, KnownReleaseTimes, RUNNING } from '../updating.ts';

/** The service over a copy with the button, its switch and the copy's own word on it (null: none). */
function serviceWith(switches: KeptNightSwitch, isOnByCopy: boolean | null = null): UpdateService {
  const times = new KnownReleaseTimes({ '1.5.0': '2026-12-16T21:40' });
  const button = buttonOf(new FakeUpdater(), { switches, isOnByCopy, times });
  return new UpdateService(RUNNING, new FakeReleases(['1.4.0', '1.5.0', '1.5.0-night']), button);
}

/** The night updates as Settings shows them, a night missed while they are on. */
function shown(isOn: boolean, isLocked = false): unknown {
  return { locked: isLocked, on: isOn, last: null, missed: isOn ? '1.5.0' : null };
}

test('the switch is on before anyone turns it, then shown as last turned, with who turned it kept', async () => {
  const switches = new KeptNightSwitch();
  const service = serviceWith(switches);
  const before = (await service.status()).night;
  const off = await service.turnNight(false, 'Lee');
  const [by, read] = [switches.turned, (await service.status()).night];
  const on = await service.turnNight(true, 'Nadia');
  assert.deepEqual(
    [before, off, read, by, on, switches.turned],
    [shown(true), shown(false), shown(false), { isOn: false, by: 'Lee' }, shown(true), { isOn: true, by: 'Nadia' }],
  );
});

test('the environment decides the switch over the one kept, Settings says so, and a turn is refused', async () => {
  const [on, off] = [new KeptNightSwitch(false), new KeptNightSwitch(true)];
  const [lockedOn, lockedOff] = [serviceWith(on, true), serviceWith(off, false)];
  await assert.rejects(
    lockedOn.turnNight(false, 'Lee'),
    new RefusedError("this copy's .env sets VIKHA_AUTO_UPDATE=on, which Settings cannot change"),
  );
  await assert.rejects(
    lockedOff.turnNight(true, 'Lee'),
    new RefusedError("this copy's .env sets VIKHA_AUTO_UPDATE=off, which Settings cannot change"),
  );
  assert.deepEqual(
    [(await lockedOn.status()).night, (await lockedOff.status()).night, on.turned?.by, off.turned?.by],
    [shown(true, true), shown(false, true), 'Nadia', 'Nadia'],
  );
});

test('the environment decides the switch also while the one kept cannot be read', async () => {
  const status = await serviceWith(new KeptNightSwitch(null, new Error('the database is down')), true).status();
  assert.deepEqual([status.night, status.problem], [shown(true, true), null]);
});

test('a copy updated by command has no night updates to turn on or off', async () => {
  const service = new UpdateService(RUNNING, new FakeReleases(), null);
  await assert.rejects(service.turnNight(false, 'Lee'), /updated by command/u);
});

test('a switch that cannot be read is said in the status, shown neither on nor off, and no night is said missed', async () => {
  const status = await serviceWith(new KeptNightSwitch(null, new Error('the database is down'))).status();
  assert.deepEqual(
    [status.night, status.problem],
    [{ locked: false, last: null, missed: null }, 'whether night updates are on is unknown: the database is down'],
  );
});
