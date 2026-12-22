// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings read again while the page is open: someone's change is taken with its version, the person's own
 * is never undone, and a version is never taken for settings the page does not show.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoAccessError } from '../../../src/application/noAccess.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { makeShared } from '../../fixtures.ts';
import { makeSettingsServer } from '../../settingsServer.ts';

const [THEIRS, OURS] = [makeShared({ blockedLimit: 8 }), makeShared({ blockedLimit: 9 })];

/** A page that opened with the server's settings. */
async function makeOpened() {
  const server = makeSettingsServer();
  const keeper = new SettingsKeeper(server.store);
  await keeper.read();
  return { server, keeper };
}

/** The settings a read again shows after someone's change, then what the server keeps after the person's next save. */
async function takenThenKept({ server, keeper }: Awaited<ReturnType<typeof makeOpened>>) {
  const taken = (await keeper.again())();
  await keeper.keep(OURS);
  return [taken, server.kept()];
}

void test('AC1: someone’s change is shown, and the next save goes over it instead of being refused as stale', async () => {
  const page = await makeOpened();
  page.server.change(THEIRS);
  assert.deepEqual(await takenThenKept(page), [THEIRS, OURS]);
});

void test('someone’s change read but not shown is not saved over: the save is refused as stale', async () => {
  const { server, keeper } = await makeOpened();
  server.change(THEIRS);
  await keeper.again();
  await assert.rejects(keeper.keep(OURS), { conflict: true });
  assert.deepEqual(server.kept(), THEIRS);
});

void test('the page’s own save, told back to it, changes nothing', async () => {
  const { keeper } = await makeOpened();
  await keeper.keep(OURS);
  assert.equal((await keeper.again())(), 'unchanged');
});

void test('the workspace’s part someone changed is taken with the settings', async () => {
  const { server, keeper } = await makeOpened();
  server.change({ ...makeShared(), workspace: { currency: 'EUR' } });
  assert.deepEqual([(await keeper.again())(), keeper.workspace()], [makeShared(), { currency: 'EUR' }]);
});

void test('what was read before the person’s save, or while one waits, is overtaken', async () => {
  const { keeper } = await makeOpened();
  const before = await keeper.again();
  const saving = keeper.keep(OURS);
  const during = before();
  await saving;
  assert.deepEqual([during, before()], ['overtaken', 'overtaken']);
});

void test('a report that changes nothing overtakes nothing once it is done', async () => {
  const { server, keeper } = await makeOpened();
  server.change(THEIRS);
  const take = await keeper.again();
  await keeper.keep(makeShared());
  assert.deepEqual(take(), THEIRS);
});

void test('a read waits for the save before it', async () => {
  const { server, keeper } = await makeOpened();
  const saving = keeper.keep(OURS);
  const take = await keeper.again();
  await saving;
  assert.deepEqual([take(), server.kept()], ['unchanged', OURS]);
});

void test('a change the server failed to keep stays on the page, and is saved when tried again', async () => {
  const { server, keeper } = await makeOpened();
  server.failNext(new Error('HTTP 502'));
  await assert.rejects(keeper.keep(OURS), /HTTP 502/u);
  const held = (await keeper.again())();
  await keeper.keep(OURS);
  server.change(THEIRS);
  assert.deepEqual([held, (await keeper.again())()], ['unchanged', THEIRS]);
});

void test('a change refused as stale stays on the page until it is loaded again, a repeated report of it too', async () => {
  const { server, keeper } = await makeOpened();
  server.change(THEIRS);
  await assert.rejects(keeper.keep(OURS), { conflict: true });
  const first = (await keeper.again())();
  await keeper.keep(OURS);
  const second = (await keeper.again())();
  assert.deepEqual([first, second], ['unchanged', 'unchanged']);
});

void test('a change its person may not make gives way to someone’s', async () => {
  const { server, keeper } = await makeOpened();
  server.failNext(new NoAccessError('You may not edit the settings of this workspace'));
  await assert.rejects(keeper.keep(OURS), NoAccessError);
  server.change(THEIRS);
  assert.deepEqual((await keeper.again())(), THEIRS);
});

void test('a stale save of the workspace’s window stops no later save once the settings are read again', async () => {
  const page = await makeOpened();
  page.server.change(THEIRS);
  await assert.rejects(page.keeper.keepWorkspace({ currency: 'EUR' }), { conflict: true });
  assert.deepEqual(await takenThenKept(page), [THEIRS, OURS]);
});

void test('a page opened without the server’s settings goes on with this browser’s', async () => {
  const keeper = new SettingsKeeper(makeSettingsServer().store);
  assert.equal((await keeper.again())(), 'unchanged');
});

void test('the workspace’s part is kept beside the person’s last change, not the settings the page opened with', async () => {
  const { server, keeper } = await makeOpened();
  await keeper.keep(OURS);
  await keeper.keepWorkspace({ currency: 'EUR' });
  assert.deepEqual(server.kept(), { ...OURS, workspace: { currency: 'EUR' } });
});
