// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switch of the copy's night updates on the page: GanttApp is handed the copy's own value among the workspace's
 * settings, and a turn it reports goes to the copy, never to the settings save.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerUpdates } from '@vikha/domain';
import { NoAccessError } from '../../../src/application/noAccess.ts';
import { NightSwitch } from '../../../src/application/nightSwitch.ts';
import type { SharedSettings } from '../../../src/application/ports.ts';
import { makeShared, reporter, serverUpdates } from '../../fixtures.ts';

/** The server's answer about versions while night updates are so; undefined: it could not read the switch. */
function answerOf(isOn: boolean | undefined): ServerUpdates {
  return serverUpdates({ night: { locked: false, last: null, ...(isOn === undefined ? {} : { on: isOn }) } });
}

/** What GanttApp reports: the shared settings with the switch among them. */
function report(isOn: boolean, over: Partial<SharedSettings> = {}): SharedSettings {
  return Object.assign(makeShared(over), { autoUpdate: isOn });
}

/**
 * The page's switch over a copy whose night updates are `isOn`, null before the first answer; `refusals` are how its
 * next turns fail, one each.
 */
function makeSwitch(isOn: boolean | null, ...refusals: readonly Error[]) {
  const [sent, saved, left, heard] = [[] as string[], [] as SharedSettings[], [...refusals], reporter()];
  let [isKept, answer] = [isOn ?? true, isOn === null ? null : answerOf(isOn)];
  const night = new NightSwitch({
    turn: (isTurnedOn) => {
      sent.push(isTurnedOn ? 'on' : 'off');
      const refusal = left.shift();
      if (refusal !== undefined) return Promise.reject(refusal);
      isKept = isTurnedOn;
      return Promise.resolve();
    },
    shown: () => answer,
    read: () => {
      answer = answerOf(isKept);
      return Promise.resolve();
    },
    reporter: heard,
  });
  const save = (shared: SharedSettings): Promise<void> => {
    saved.push(shared);
    return Promise.resolve();
  };
  /** The server's next answer: night updates are so in the copy now. */
  const hear = (isNow: boolean | undefined): void => {
    answer = answerOf(isNow);
  };
  const tell = (reported: SharedSettings): Promise<void> => night.keep(reported, save);
  return { night, tell, hear, sent, saved, reports: heard.reports };
}

/** The switch once the page is drawn with these settings and GanttApp reported them as it opened. */
async function makeOpened(isOn: boolean, ...refusals: readonly Error[]) {
  const page = makeSwitch(isOn, ...refusals);
  const settings = makeShared();
  page.night.over(settings);
  await page.tell(report(isOn));
  return { ...page, settings };
}

void test('GanttApp is handed the copy’s switch among the workspace’s settings', () => {
  const { night } = makeSwitch(false);
  assert.deepEqual(night.over({ blockedLimit: 5 }), { blockedLimit: 5, autoUpdate: false });
});

void test('before the first answer, and while the server cannot say, the settings are handed with no switch', () => {
  const { night, hear } = makeSwitch(null);
  const settings = { blockedLimit: 5 };
  const before = night.over(settings);
  hear(undefined);
  assert.deepEqual([before, night.over(settings)], [settings, settings]);
});

void test('with no settings of the server’s none are handed: GanttApp keeps its own', () => {
  assert.equal(makeSwitch(false).night.over(null), null);
});

void test('while neither the settings nor the switch changed, GanttApp is handed the very same object', () => {
  const { night, hear } = makeSwitch(false);
  const settings = makeShared();
  const first = night.over(settings);
  assert.strictEqual(night.over(settings), first);
  hear(false);
  assert.strictEqual(night.over(settings), first);
});

void test('a turn made in another workspace shows at the next answer, over the settings as last changed here', async () => {
  const { night, tell, hear, settings, sent } = await makeOpened(true);
  await tell(report(true, { blockedLimit: 9 }));
  hear(false);
  assert.deepEqual([night.over(settings), sent], [{ ...makeShared({ blockedLimit: 9 }), autoUpdate: false }, []]);
});

void test('settings someone else changed are handed with the copy’s switch as it is shown', async () => {
  const { night } = await makeOpened(false);
  assert.deepEqual(night.over({ blockedLimit: 7 }), { blockedLimit: 7, autoUpdate: false });
});

void test('a turn goes to the copy, off and on again, and the settings saved never carry it', async () => {
  const { tell, sent, saved } = await makeOpened(true);
  await tell(report(false));
  await tell(report(true));
  assert.deepEqual(
    [sent, saved],
    [
      ['off', 'on'],
      [makeShared(), makeShared(), makeShared()],
    ],
  );
});

void test('a turn kept hands GanttApp nothing new: it shows it already, and settings drawn later carry it', async () => {
  const { night, tell, settings } = await makeOpened(true);
  const before = night.over(settings);
  await tell(report(false));
  assert.strictEqual(night.over(settings), before);
  assert.deepEqual(night.over({ blockedLimit: 7 }), { blockedLimit: 7, autoUpdate: false });
});

void test('what GanttApp reports as it opens turns nothing, even when the copy’s answer came in between', async () => {
  const { night, tell, hear, sent } = makeSwitch(null);
  const settings = makeShared();
  night.over(settings);
  hear(false);
  night.over(settings);
  await tell(report(true));
  await tell(report(false, { blockedLimit: 9 }));
  assert.deepEqual(sent, []);
});

void test('a switch turned before the server ever said how it stands is a turn', async () => {
  const { night, tell, sent } = makeSwitch(null);
  night.over(makeShared());
  await tell(report(true));
  await tell(report(false));
  assert.deepEqual(sent, ['off']);
});

void test('a switch told again as it opened, the server never having said how it stands, is no turn', async () => {
  const { night, tell, sent } = makeSwitch(null);
  night.over(makeShared());
  await tell(report(true));
  await tell(report(true, { blockedLimit: 9 }));
  assert.deepEqual(sent, []);
});

void test('settings reported with no switch among them are saved, and turn nothing', async () => {
  const { tell, sent, saved } = await makeOpened(false);
  await tell(makeShared({ blockedLimit: 9 }));
  assert.deepEqual([sent, saved.at(-1)], [[], makeShared({ blockedLimit: 9 })]);
});

void test('a turn the server did not keep rejects and is reported; the same settings told again send it again', async () => {
  const { tell, sent, reports } = await makeOpened(true, new Error('HTTP 500'));
  await assert.rejects(tell(report(false)), /HTTP 500/u);
  await tell(report(false));
  await tell(report(false));
  assert.deepEqual([sent, reports], [['off', 'off'], [['HTTP 500', { action: 'turn the night updates' }]]]);
});

void test('a turn that was not kept stays shown while the server has answered nothing since, and is sent again', async () => {
  const { night, tell, settings, sent } = await makeOpened(true, new Error('HTTP 500'));
  await assert.rejects(tell(report(false)), /HTTP 500/u);
  const shown = night.over({ ...settings });
  await tell(report(false));
  assert.deepEqual([shown, sent], [{ ...settings, autoUpdate: false }, ['off', 'off']]);
});

void test('after a turn that was not kept, the next answer shows the switch as the copy has it, and sends nothing', async () => {
  const { night, tell, hear, settings, sent } = await makeOpened(true, new Error('HTTP 500'));
  await assert.rejects(tell(report(false)), /HTTP 500/u);
  hear(true);
  const shown = night.over(settings);
  await tell(report(true));
  assert.deepEqual([shown, sent], [{ ...settings, autoUpdate: true }, ['off']]);
});

void test('a turn refused to this person is no fault of the page, and the switch goes back at once', async () => {
  const refusal = new NoAccessError('Only the copy’s owner turns the night updates');
  const { night, tell, settings, sent, reports } = await makeOpened(true, refusal);
  await assert.rejects(tell(report(false)), refusal);
  const shown = night.over(settings);
  await tell(report(true));
  assert.deepEqual([shown, sent, reports], [{ ...settings, autoUpdate: true }, ['off'], []]);
});

void test('an answer read while a turn waits is older than it, and does not undo it on the page', async () => {
  const { night, tell, hear, settings } = await makeOpened(true);
  const before = night.over(settings);
  const turning = tell(report(false));
  hear(true);
  const during = night.over(settings);
  await turning;
  assert.strictEqual(during, before);
  assert.deepEqual(night.over({ ...settings }), { ...settings, autoUpdate: false });
});

void test('settings the server did not keep reject though the turn was kept', async () => {
  const { night, sent } = await makeOpened(true);
  const refused = night.keep(report(false), () => Promise.reject(new Error('HTTP 400')));
  await assert.rejects(refused, /HTTP 400/u);
  assert.deepEqual(sent, ['off']);
});
