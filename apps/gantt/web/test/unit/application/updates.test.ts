// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's updates: what the server says is read (its problem reported), a newer server is offered as a reload,
 * and an update started from Settings is followed until the page reloads onto it or it ends without it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  availableOver,
  followUpdate,
  MAX_POLLS,
  POLL_MS,
  readUpdates,
  startUpdate,
  updateActions,
  type Following,
  type UpdatesSource,
} from '../../../src/application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import { fakeNamedCall } from '../../calls.ts';
import { reporter, serverUpdates } from '../../fixtures.ts';

/**
 * A server answering these in turn (an Error is a failed request), the last one again once they run out; each update and
 * channel asked for is kept in `started`, done or refused with `refusal`.
 */
function source(answers: (ServerUpdates | Error)[], refusal: Error | null = null) {
  const { names: started, call: act } = fakeNamedCall(refusal);
  const acts = { start: act, choose: act, turnNight: (isOn: boolean) => act(isOn ? 'on' : 'off') };
  const s: UpdatesSource = {
    ...acts,
    check: () => {
      const now = answers[answers.length - 1];
      if (now === undefined) return Promise.reject(new Error('no answer'));
      return now instanceof Error ? Promise.reject(now) : Promise.resolve(now);
    },
    status: () => {
      const next = answers.length > 1 ? answers.shift() : answers[0];
      if (next === undefined) return Promise.reject(new Error('no answer'));
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
  };
  return { s, started };
}

/** Following over this server, its waits, reloads, draws and reports kept. */
function makeFollowing(s: UpdatesSource) {
  const events: string[] = [];
  const kept = reporter();
  const f: Following = {
    source: s,
    wait: (ms) => {
      events.push(`wait ${String(ms)}`);
      return Promise.resolve();
    },
    reload: () => events.push('reload'),
    draw: (updates) => events.push(`draw ${updates.current} ${JSON.stringify(updates.update)}`),
    reporter: kept,
  };
  return { f, events, kept };
}

void test("the server's answer is read, and a problem it names is reported", async () => {
  const kept = reporter();
  const read = await readUpdates(source([serverUpdates({ problem: 'the image is not public' })]).s, kept);
  assert.equal(read?.current, '1.4.0');
  assert.deepEqual(kept.reports, [['the image is not public', { action: 'read the updates' }]]);
});

void test('a server that cannot be reached reads as null, reported', async () => {
  const kept = reporter();
  assert.equal(await readUpdates(source([new Error('offline')]).s, kept), null);
  assert.deepEqual(kept.reports, [['offline', { action: 'read the updates' }]]);
});

/** A page of this version, built from the commit the server is, or from another. */
function pageOf(current: string, build = 'abc1234'): { readonly current: string; readonly build: string } {
  return { current, build };
}

void test('a reload is offered when the server runs a newer version than the page, and not an older one', () => {
  assert.deepEqual(
    availableOver(pageOf('1.4.0'), serverUpdates({ current: '1.10.0', notesUrl: 'https://n.test/1.10.0' })),
    {
      version: '1.10.0',
      notesUrl: 'https://n.test/1.10.0',
    },
  );
  assert.deepEqual(availableOver(pageOf('1.4.0'), serverUpdates({ current: '1.5.0', notesUrl: null })), {
    version: '1.5.0',
    notesUrl: null,
  });
  assert.equal(availableOver(pageOf('1.10.0'), serverUpdates({ current: '1.9.0' })), null);
  assert.equal(availableOver(pageOf('1.4.0'), serverUpdates()), null);
});

void test('AC4: a page of the version the server runs, built from another commit, is offered the build of the server by its name', () => {
  const server = serverUpdates({ notesUrl: 'https://n.test/1.4.0' });
  assert.deepEqual(availableOver(pageOf('1.4.0', '1a2b3c4'), server), { version: 'edge-abc1234', notesUrl: null });
});

void test('no reload is offered over a build that one of the two does not say, or over a newer version than the server runs', () => {
  const server = serverUpdates();
  assert.equal(availableOver(pageOf('1.4.0', ''), server), null);
  assert.equal(availableOver(pageOf('1.4.0', '1a2b3c4'), { ...server, build: '' }), null);
  assert.equal(availableOver(pageOf('1.5.0', '1a2b3c4'), server), null);
  assert.equal(availableOver(pageOf('', '1a2b3c4'), server), null);
});

void test('the button starts a newer Edge build, and the page reloads once the server runs that build of its version', async () => {
  const latest = { version: 'edge-1a2b3c4' };
  const server = source([serverUpdates({ latest }), serverUpdates({ build: '1a2b3c4' })]);
  const { f, events } = makeFollowing(server.s);
  await startUpdate(f, serverUpdates({ latest }));
  assert.deepEqual(
    [server.started, events],
    [['edge-1a2b3c4'], ['wait 2000', 'draw 1.4.0 null', 'wait 2000', 'reload']],
  );
});

void test('the button starts the newest release, each step is drawn, and the page reloads once the server runs it', async () => {
  const restarting = new Error('Failed to fetch');
  const server = source([
    serverUpdates({ update: { step: 'backup', version: '1.5.0' } }),
    restarting,
    serverUpdates({ current: '1.5.0' }),
  ]);
  const { f, events, kept } = makeFollowing(server.s);
  await startUpdate(f, serverUpdates());
  assert.deepEqual(server.started, ['1.5.0']);
  assert.deepEqual(events, [
    'wait 2000',
    'draw 1.4.0 {"step":"backup","version":"1.5.0"}',
    'wait 2000',
    'wait 2000',
    'reload',
  ]);
  assert.deepEqual(kept.reports, []);
});

void test('a release that did not start is drawn rolled back, and the page stays', async () => {
  const back = serverUpdates({ update: { outcome: 'rolledBack', version: '1.5.0' } });
  const { f, events } = makeFollowing(source([back]).s);
  await followUpdate(f, '1.5.0');
  assert.deepEqual(events, ['wait 2000', 'draw 1.4.0 {"outcome":"rolledBack","version":"1.5.0"}']);
});

void test('a refused start is reported and the page drawn with what the server says now', async () => {
  const server = source([serverUpdates()], new Error('1.5.0 is not a published release'));
  const { f, events, kept } = makeFollowing(server.s);
  await startUpdate(f, serverUpdates());
  assert.deepEqual(events, ['draw 1.4.0 null']);
  assert.deepEqual(kept.reports, [
    ['1.5.0 is not a published release', { action: 'start the update', target: '1.5.0' }],
  ]);
});

void test('a refused start while the server cannot be reached is reported twice and nothing drawn', async () => {
  const server = source([new Error('offline')], new Error('Failed to fetch'));
  const { f, events, kept } = makeFollowing(server.s);
  await startUpdate(f, serverUpdates());
  assert.deepEqual([events, kept.reports.length], [[], 2]);
});

void test('nothing starts when no newer release is offered', async () => {
  const server = source([serverUpdates()]);
  const { f, events } = makeFollowing(server.s);
  await startUpdate(f, serverUpdates({ latest: null }));
  assert.deepEqual([server.started, events], [[], []]);
});

void test('an update never seen to end is given up after ten minutes and its last failure reported', async () => {
  const { f, events, kept } = makeFollowing(source([new Error('Failed to fetch')]).s);
  await followUpdate(f, '1.5.0');
  assert.deepEqual([events.length, MAX_POLLS * POLL_MS], [300, 600_000]);
  assert.deepEqual(kept.reports, [['Failed to fetch', { action: 'follow the update', target: '1.5.0' }]]);
});

void test('an update that runs on and on is given up with a reason of its own', async () => {
  const running = serverUpdates({ update: { step: 'restart', version: '1.5.0' } });
  const { f, kept } = makeFollowing(source([running]).s);
  await followUpdate(f, '1.5.0');
  assert.deepEqual(kept.reports, [
    ['the update to 1.5.0 did not end', { action: 'follow the update', target: '1.5.0' }],
  ]);
});

void test('a check draws what the server read now, and a failed one rejects with its reason and draws nothing', async () => {
  const found = makeFollowing(source([serverUpdates({ current: '1.4.0' })]).s);
  await updateActions(found.f, () => null).onCheck();
  const failed = makeFollowing(source([new Error('The check for updates failed: connect ETIMEDOUT')]).s);
  await assert.rejects(
    updateActions(failed.f, () => null).onCheck(),
    /The check for updates failed: connect ETIMEDOUT/u,
  );
  assert.deepEqual([found.events, failed.events], [['draw 1.4.0 null'], []]);
});

void test('AC4: a channel chosen is kept at the server, then the page is drawn with what the server says now', async () => {
  const server = source([serverUpdates({ current: '1.4.0' })]);
  const { f, events } = makeFollowing(server.s);
  await updateActions(f, () => null).onChannel('edge');
  assert.deepEqual([server.started, events], [['edge'], ['draw 1.4.0 null']]);
});

void test('#374: a channel the server refuses rejects with its reason, nothing drawn', async () => {
  const { f, events } = makeFollowing(source([serverUpdates()], new Error('the copy sets its channel itself')).s);
  await assert.rejects(updateActions(f, () => null).onChannel('edge'), /the copy sets its channel itself/u);
  assert.deepEqual(events, []);
});

void test('#374: a channel kept, its offer unread, is no refusal: the failure is reported and nothing drawn', async () => {
  const { f, events, kept } = makeFollowing(source([new Error('offline')]).s);
  await updateActions(f, () => null).onChannel('stable');
  assert.deepEqual([events, kept.reports], [[], [['offline', { action: 'read the updates' }]]]);
});

void test('the update button starts what the server last offered, and nothing before its first answer', () => {
  const server = source([serverUpdates()]);
  const { f } = makeFollowing(server.s);
  updateActions(f, () => null).onUpdate();
  const before = [...server.started];
  updateActions(f, () => serverUpdates()).onUpdate();
  assert.deepEqual([before, server.started], [[], ['1.5.0']]);
});
