// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: opened with the copy's real values and the page's own parts, a save kept in the
 * shared settings beside GanttApp's, and a change the page does not keep refused before anything is sent.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceView } from '@vikha/domain';
import type { KeptSettings, SettingsDocument, SettingsStore, WorkspaceViews } from '../../../src/application/ports.ts';
import { ConflictError } from '../../../src/application/ports.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { openWorkspaceSetup, WorkspaceSetupKeeper } from '../../../src/application/workspaceSetup.ts';
import { makeShared, reporter } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

/** A store at version 4 holding these settings, each save kept with the version it was sent over. */
function storeAt4(settings: Partial<SettingsDocument> | null, refusal: Error | null = null) {
  const saved: [SettingsDocument, number | null][] = [];
  const kept: KeptSettings | null = settings === null ? null : { settings, version: 4 };
  const s: SettingsStore = {
    read: () => Promise.resolve(kept),
    save: (x, version) => {
      saved.push([x, version]);
      return refusal === null ? Promise.resolve((version ?? 0) + 1) : Promise.reject(refusal);
    },
  };
  return { s, saved };
}

/** The server's workspace: this view, or a read that fails. */
function views(view: WorkspaceView | null | Error): WorkspaceViews {
  return { read: () => (view instanceof Error ? Promise.reject(view) : Promise.resolve(view)) };
}

/** A setup keeper over this view and these settings, both read, and what the settings store was asked to save. */
async function opened(view: WorkspaceView | null, settings: Partial<SettingsDocument> | null, refusal?: Error) {
  const st = storeAt4(settings, refusal ?? null);
  const settingsKeeper = new SettingsKeeper(st.s);
  await settingsKeeper.read();
  const reported = reporter();
  const keeper = new WorkspaceSetupKeeper(views(view), { settings: settingsKeeper, reporter: reported });
  await openWorkspaceSetup(keeper, reported);
  return { keeper, settingsKeeper, saved: st.saved, reported };
}

void test('the shared settings open without the workspace’s part, which the window shows over the copy’s values', async () => {
  const { keeper, settingsKeeper } = await opened(makeWorkspaceView(), {
    ...makeShared(),
    workspace: { currency: 'EUR' },
  });
  const shown = keeper.shown();
  assert.deepEqual(await new SettingsKeeper(storeAt4({ ...makeShared(), workspace: {} }).s).read(), makeShared());
  assert.deepEqual(
    [shown?.name, shown?.currency, shown?.holidays, settingsKeeper.workspace()],
    ['Acme', 'EUR', 'none', { currency: 'EUR' }],
  );
});

void test('the window is drawn with the same setup until it changes, so an open window keeps its edits', async () => {
  const { keeper } = await opened(makeWorkspaceView(), makeShared());
  assert.equal(keeper.shown(), keeper.shown());
});

void test('a save keeps the page’s parts beside the shared settings, and shows them after it', async () => {
  const { keeper, saved } = await opened(makeWorkspaceView(), makeShared());
  const next = { ...shownBy(keeper), currency: 'EUR' };
  const after = await keeper.save(next);
  assert.deepEqual(saved, [[{ ...makeShared(), workspace: { currency: 'EUR', holidays: 'none' } }, 4]]);
  assert.deepEqual([after.currency, keeper.shown()?.currency], ['EUR', 'EUR']);
});

void test('a later change of GanttApp’s settings keeps the workspace’s part it carries', async () => {
  const { settingsKeeper, saved } = await opened(makeWorkspaceView(), {
    ...makeShared(),
    workspace: { holidays: 'PL' },
  });
  await settingsKeeper.keep(makeShared({ blockedLimit: 9 }));
  assert.deepEqual(saved, [[{ ...makeShared({ blockedLimit: 9 }), workspace: { holidays: 'PL' } }, 4]]);
});

void test('a change to what the copy runs on is refused, naming the parts, and nothing is sent or reported', async () => {
  const { keeper, saved, reported } = await opened(makeWorkspaceView(), makeShared());
  const next = { ...shownBy(keeper), name: 'Lumen', tz: 'Europe/Warsaw' };
  await assert.rejects(keeper.save(next), {
    name: 'NotKeptError',
    message: 'Vikha does not keep a change to these settings here yet: name, tz',
  });
  assert.deepEqual([saved, reported.reports], [[], []]);
});

void test('turning the AI on alone is refused too: it needs the workspace’s key, which the window does not keep', async () => {
  const { keeper, saved } = await opened(makeWorkspaceView(), makeShared());
  const next = { ...shownBy(keeper), ai: { on: true, provider: 'anthropic' as const } };
  await assert.rejects(keeper.save(next), { message: 'Vikha does not keep a change to these settings here yet: ai' });
  assert.deepEqual(saved, []);
});

void test('a save the server refuses rejects and is reported; one refused as stale rejects and is not', async () => {
  const failing = await opened(makeWorkspaceView(), makeShared(), new Error('HTTP 500'));
  const stale = await opened(makeWorkspaceView(), makeShared(), new ConflictError('The settings changed'));
  const next = (keeper: WorkspaceSetupKeeper) => ({ ...shownBy(keeper), currency: 'EUR' });
  await assert.rejects(failing.keeper.save(next(failing.keeper)), /HTTP 500/u);
  await assert.rejects(stale.keeper.save(next(stale.keeper)), { conflict: true });
  assert.deepEqual(
    [failing.reported.reports, stale.reported.reports],
    [[['HTTP 500', { action: 'save the workspace’s settings' }]], []],
  );
});

void test('no workspace, or a person who may not see its settings: no window, and a save is refused', async () => {
  const { keeper } = await opened(null, makeShared());
  assert.equal(keeper.shown(), null);
  await assert.rejects(keeper.save(setupOfNothing()), /The workspace’s settings were not read/u);
});

void test('a read that fails is reported and leaves no window', async () => {
  const reported = reporter();
  const keeper = new WorkspaceSetupKeeper(views(new Error('HTTP 502')), {
    settings: new SettingsKeeper(storeAt4(null).s),
    reporter: reported,
  });
  await openWorkspaceSetup(keeper, reported);
  assert.deepEqual(
    [keeper.shown(), reported.reports],
    [null, [['HTTP 502', { action: 'read the workspace’s settings' }]]],
  );
});

void test('the workspace’s part is never kept before the settings were read, so no one’s settings are lost', async () => {
  const keeper = new SettingsKeeper(storeAt4(makeShared()).s);
  await assert.rejects(keeper.keepWorkspace({ currency: 'EUR' }), /The settings were not read/u);
});

/** The setup the keeper shows; throws when it shows none. */
function shownBy(keeper: WorkspaceSetupKeeper) {
  const shown = keeper.shown();
  if (shown === null) throw new Error('no setup shown');
  return shown;
}

/** A setup as a window would save it with nothing read. */
function setupOfNothing() {
  return { ...makeWorkspaceSetupShape(), name: 'Acme' };
}

/** The least a setup holds. */
function makeWorkspaceSetupShape() {
  return {
    name: '',
    source: 'jira' as const,
    jira: { site: '', email: '', tokenSet: false, project: null },
    fields: {},
    statuses: {},
    team: [],
    calendar: '',
    priorities: '',
    currency: 'USD',
    tz: 'UTC',
    holidays: 'none',
  };
}
