// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings: the page opens with the server's copy, draws only once it is in, and keeps every change there.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SettingsStore, SharedSettings } from '../../../src/application/ports.ts';
import { keepSettings, openSettings, startPage } from '../../../src/application/settings.ts';
import { reporter, makeShared } from '../../fixtures.ts';

const kept: SharedSettings = makeShared({
  blockedLimit: 5,
  emptyMonths: 'hide',
  hiddenProjects: ['beta'],
  emptyProjects: 'hide',
  peopleOrder: ['dev-1'],
  priorities: { beta: 40 },
  people: { 'dev-1': { hours: 120 } },
  deadlines: { beta: 'ongoing' },
});

function store(read: () => Promise<Partial<SharedSettings> | null>) {
  const saved: SharedSettings[] = [];
  const s: SettingsStore = {
    read,
    save: (x) => {
      saved.push(x);
      return Promise.resolve();
    },
  };
  return { s, saved };
}

void test("open with the server's settings", async () => {
  assert.deepEqual(await openSettings(store(() => Promise.resolve(kept)).s, reporter()), kept);
});

void test('nothing saved yet: open with none, so the defaults apply and are kept for everyone', async () => {
  assert.deepEqual(await openSettings(store(() => Promise.resolve(null)).s, reporter()), {});
});

void test("no server: null, so the browser keeps them and nothing is saved over everyone's; it is reported", async () => {
  const reported = reporter();
  assert.equal(await openSettings(store(() => Promise.reject(new Error('offline'))).s, reported), null);
  assert.deepEqual(reported.reports, [['offline', { action: 'read the settings' }]]);
});

void test('the plan is asked for at once, and nothing is drawn before the settings are in', async () => {
  const events: string[] = [];
  let settle: (v: Partial<SharedSettings>) => void = () => undefined;
  const st = store(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  const started = startPage(
    { store: st.s, reporter: reporter() },
    () => {
      events.push('plan asked');
      return Promise.resolve('plan');
    },
    (opened, saved) => {
      events.push(`${opened} ${JSON.stringify(saved)}`);
    },
  );
  await Promise.resolve();
  assert.deepEqual(events, ['plan asked']);
  settle(kept);
  await started;
  assert.deepEqual(events, ['plan asked', `loading ${JSON.stringify(kept)}`, `plan ${JSON.stringify(kept)}`]);
});

void test('the shared settings are kept as they come', async () => {
  const st = store(() => Promise.resolve(null));
  await keepSettings(st.s, kept);
  assert.deepEqual(st.saved, [kept]);
});

void test('a change the server refuses rejects, never passes silently', async () => {
  const s: SettingsStore = { read: () => Promise.resolve(null), save: () => Promise.reject(new Error('HTTP 400')) };
  await assert.rejects(keepSettings(s, kept), /HTTP 400/);
});
