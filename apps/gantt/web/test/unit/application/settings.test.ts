// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings: the page opens with the server's copy, draws only once it is in, and keeps every change there
 * over the version it read, one save after another; a save refused as stale stops the saves and rejects as a conflict.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError } from '../../../src/application/ports.ts';
import type { KeptSettings, SettingsDocument, SettingsStore, SharedSettings } from '../../../src/application/ports.ts';
import { keepSettings, openSettings, SettingsKeeper, startPage } from '../../../src/application/settings.ts';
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

/** A store that answers `read` with what it is given and keeps each save with the version it was sent over. */
function store(read: () => Promise<KeptSettings | null>, save?: SettingsStore['save']) {
  const saved: [SettingsDocument, number | null][] = [];
  const s: SettingsStore = {
    read,
    save:
      save ??
      ((x, version) => {
        saved.push([x, version]);
        return Promise.resolve((version ?? 0) + 1);
      }),
  };
  return { s, saved };
}

/**
 * A store at version 2 whose saves write the version they were sent over to `sent` and answer as `answer` says for
 * the save's number (1 for the first).
 */
function storeAt2(sent: (number | null)[], answer: (save: number) => Promise<number>): SettingsStore {
  return store(
    () => Promise.resolve({ settings: kept, version: 2 }),
    (_x, version) => {
      sent.push(version);
      return answer(sent.length);
    },
  ).s;
}

/** A keeper over the store. */
function keeperOf(s: SettingsStore): SettingsKeeper {
  return new SettingsKeeper(s);
}

/** A store at version 2 that refuses every save as stale, each version it was sent over written to `sent`. */
function staleAt2(sent: (number | null)[]): SettingsStore {
  return storeAt2(sent, () => Promise.reject(new ConflictError('The settings changed since this page read them')));
}

void test("open with the server's settings", async () => {
  const opened = await openSettings(
    keeperOf(store(() => Promise.resolve({ settings: kept, version: 3 })).s),
    reporter(),
  );
  assert.deepEqual(opened, kept);
});

void test('a night updates switch left in the saved settings is not opened with, and opening saves nothing over it', async () => {
  const left = Object.assign(makeShared(), { autoUpdate: false });
  const st = store(() => Promise.resolve({ settings: left, version: 3 }));
  const keeper = keeperOf(st.s);
  const opened = await openSettings(keeper, reporter());
  await keeper.keep(makeShared());
  assert.deepEqual([opened, st.saved], [makeShared(), []]);
});

void test('nothing saved yet: open with none, so the defaults apply and are kept for everyone', async () => {
  assert.deepEqual(await openSettings(keeperOf(store(() => Promise.resolve(null)).s), reporter()), {});
});

void test("no server: null, so the browser keeps them and nothing is saved over everyone's; it is reported", async () => {
  const reported = reporter();
  assert.equal(await openSettings(keeperOf(store(() => Promise.reject(new Error('offline'))).s), reported), null);
  assert.deepEqual(reported.reports, [['offline', { action: 'read the settings' }]]);
});

void test('the plan is asked for at once, and nothing is drawn before the settings are in', async () => {
  const events: string[] = [];
  let settle: (v: KeptSettings) => void = () => undefined;
  const st = store(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  const started = startPage(
    { keeper: keeperOf(st.s), reporter: reporter() },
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
  settle({ settings: kept, version: 1 });
  await started;
  assert.deepEqual(events, ['plan asked', `loading ${JSON.stringify(kept)}`, `plan ${JSON.stringify(kept)}`]);
});

void test('each change is kept over the version read, then over the one the last save gave', async () => {
  const st = store(() => Promise.resolve({ settings: kept, version: 4 }));
  const keeper = keeperOf(st.s);
  await keeper.read();
  const first = makeShared({ blockedLimit: 6 });
  const later = makeShared({ blockedLimit: 7 });
  await Promise.all([keeper.keep(first), keeper.keep(later)]);
  assert.deepEqual(st.saved, [
    [first, 4],
    [later, 5],
  ]);
});

void test('before anyone saved any, the first save goes over no version', async () => {
  const st = store(() => Promise.resolve(null));
  const keeper = keeperOf(st.s);
  await keeper.read();
  await keeper.keep(kept);
  assert.deepEqual(st.saved, [[kept, null]]);
});

void test('a change the server refuses rejects, never passes silently, and the next change is still sent', async () => {
  const sent: (number | null)[] = [];
  const keeper = keeperOf(
    storeAt2(sent, (save) => (save === 1 ? Promise.reject(new Error('HTTP 400')) : Promise.resolve(3))),
  );
  await keeper.read();
  const changed = makeShared({ blockedLimit: 6 });
  await assert.rejects(keeper.keep(changed), /HTTP 400/u);
  await keeper.keep(changed);
  assert.deepEqual(sent, [2, 2]);
});

void test('a save refused as stale rejects as a conflict, and every later change rejects so without being sent', async () => {
  const sent: (number | null)[] = [];
  const keeper = keeperOf(staleAt2(sent));
  await keeper.read();
  const conflict = { conflict: true, message: 'The settings changed since this page read them' };
  await assert.rejects(keeper.keep(makeShared({ blockedLimit: 6 })), conflict);
  await assert.rejects(keeper.keep(makeShared({ blockedLimit: 9 })), conflict);
  assert.deepEqual(sent, [2]);
});

void test('a change GanttApp reports goes to the keeper, a failure is reported and still rejects for GanttApp', async () => {
  const sent: (number | null)[] = [];
  const reported = reporter();
  const keeper = keeperOf(
    storeAt2(sent, (save) => (save === 1 ? Promise.resolve(3) : Promise.reject(new Error('HTTP 500')))),
  );
  await keeper.read();
  await keepSettings({ keeper, reporter: reported }, makeShared({ blockedLimit: 6 }));
  await assert.rejects(keepSettings({ keeper, reporter: reported }, makeShared({ blockedLimit: 7 })), /HTTP 500/u);
  assert.deepEqual(sent, [2, 3]);
  assert.deepEqual(reported.reports, [['HTTP 500', { action: 'save the settings' }]]);
});

void test('a save refused as stale is no fault of the page: it rejects for GanttApp and is not reported', async () => {
  const reported = reporter();
  const keeper = keeperOf(staleAt2([]));
  await keeper.read();
  await assert.rejects(keepSettings({ keeper, reporter: reported }, makeShared({ blockedLimit: 6 })), {
    conflict: true,
  });
  assert.deepEqual(reported.reports, []);
});

void test('a change that leaves the shared settings as they are is not sent', async () => {
  const st = store(() => Promise.resolve({ settings: kept, version: 4 }));
  const keeper = keeperOf(st.s);
  await keeper.read();
  const later = makeShared({ blockedLimit: 7 });
  await keeper.keep({ ...kept });
  await keeper.keep(later);
  await keeper.keep({ ...later });
  assert.deepEqual(st.saved, [[later, 4]]);
});

void test("after a save refused as stale, a change of the viewer's own settings alone asks nothing", async () => {
  const sent: (number | null)[] = [];
  const keeper = keeperOf(staleAt2(sent));
  await keeper.read();
  const refused = makeShared({ blockedLimit: 9 });
  await assert.rejects(keeper.keep(refused), { conflict: true });
  await keeper.keep({ ...refused });
  await assert.rejects(keeper.keep(makeShared({ blockedLimit: 10 })), { conflict: true });
  assert.deepEqual(sent, [2]);
});

void test('the same settings with their keys in another order are not sent', async () => {
  const st = store(() => Promise.resolve({ settings: makeShared({ priorities: { acme: 40, beta: 60 } }), version: 4 }));
  const keeper = keeperOf(st.s);
  await keeper.read();
  await keeper.keep(makeShared({ priorities: { beta: 60, acme: 40 } }));
  assert.deepEqual(st.saved, []);
});

void test('a list in another order is a change and is sent', async () => {
  const st = store(() => Promise.resolve({ settings: makeShared({ peopleOrder: ['dev-1', 'dev-2'] }), version: 4 }));
  const keeper = keeperOf(st.s);
  await keeper.read();
  const reordered = makeShared({ peopleOrder: ['dev-2', 'dev-1'] });
  await keeper.keep(reordered);
  assert.deepEqual(st.saved, [[reordered, 4]]);
});
