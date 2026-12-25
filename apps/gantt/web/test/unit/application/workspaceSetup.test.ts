// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: opened with the copy's real values and the page's own parts; a save sends the
 * server's parts to it with why, only when one changed, keeps the page's own beside GanttApp's settings, and refuses
 * before anything is sent a change Vikha does not keep or one the copy's environment sets.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceChange, WorkspaceView, WorkspaceWhy } from '@vikha/domain';
import type { KeptSettings, SettingsDocument, SettingsStore, WorkspaceViews } from '../../../src/application/ports.ts';
import { ConflictError, RequestRefusedError } from '../../../src/application/ports.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { openWorkspaceSetup, WorkspaceSetupKeeper } from '../../../src/application/workspaceSetup.ts';
import { makeEmail, makeShared, reporter } from '../../fixtures.ts';
import { makeWorkspaceChange, makeWorkspaceView } from '../../settingUp.ts';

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

/** What the server was asked to keep, each change with why. */
type Sent = [WorkspaceChange, WorkspaceWhy][];

/** The server's workspace: this view, or a read that fails; a save answers `after`, or fails with it. */
function views(view: WorkspaceView | null | Error, sent: Sent, after: WorkspaceView | Error): WorkspaceViews {
  return {
    read: () => (view instanceof Error ? Promise.reject(view) : Promise.resolve(view)),
    save: (change, why) => {
      sent.push([change, why]);
      return after instanceof Error ? Promise.reject(after) : Promise.resolve(after);
    },
    seenBy: () => Promise.reject(new Error('unused')),
    clearExample: () => Promise.reject(new Error('unused')),
  };
}

/** Why a save was made, as the window says it. */
const WHY: WorkspaceWhy = { comment: 'Moved', summary: 'Name: Acme → Lumen Works' };

/** How the stores answer a save: the settings store fails with `settings`, the server answers `server`. */
interface Answers {
  readonly settings?: Error;
  readonly server?: WorkspaceView | Error;
}

/** A setup keeper over this view and these settings, both read, and what the settings store and the server were asked to keep. */
async function opened(view: WorkspaceView | null, settings: Partial<SettingsDocument> | null, answers: Answers = {}) {
  const st = storeAt4(settings, answers.settings ?? null);
  const settingsKeeper = new SettingsKeeper(st.s);
  await settingsKeeper.read();
  const reported = reporter();
  const sent: Sent = [];
  const server = views(view, sent, answers.server ?? makeWorkspaceView({ name: 'Lumen Works' }));
  const keeper = new WorkspaceSetupKeeper(server, { settings: settingsKeeper, reporter: reported });
  await openWorkspaceSetup(keeper, reported);
  const asked = { saved: st.saved, sent };
  return { keeper, settingsKeeper, reported, ...asked };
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
    ['Acme', 'EUR', 'PL', { currency: 'EUR' }],
  );
});

void test('the window is drawn with the same setup until it changes, so an open window keeps its edits', async () => {
  const { keeper } = await opened(makeWorkspaceView(), makeShared());
  assert.equal(keeper.shown(), keeper.shown());
});

void test('a save of the page’s parts alone keeps them beside the shared settings and sends the server nothing', async () => {
  const { keeper, saved, sent } = await opened(makeWorkspaceView(), makeShared());
  const next = { ...shownBy(keeper), currency: 'EUR' };
  const after = await keeper.save(next, WHY);
  assert.deepEqual(saved, [[{ ...makeShared(), workspace: { currency: 'EUR' } }, 4]]);
  assert.deepEqual([after.currency, keeper.shown()?.currency, sent], ['EUR', 'EUR', []]);
});

void test('a save of what the copy runs on is sent with why, and the window shows what the server answers', async () => {
  const { keeper, sent, saved } = await opened(makeWorkspaceView(), makeShared());
  const after = await keeper.save({ ...shownBy(keeper), name: 'Lumen Works', tz: 'Europe/Warsaw' }, WHY);
  assert.deepEqual(sent, [[makeWorkspaceChange({ ai: { on: false, provider: 'anthropic' } }), WHY]]);
  assert.deepEqual([after.name, keeper.shown()?.name, saved.length], ['Lumen Works', 'Lumen Works', 1]);
});

void test('a later change of GanttApp’s settings keeps the workspace’s part it carries', async () => {
  const { settingsKeeper, saved } = await opened(makeWorkspaceView(), {
    ...makeShared(),
    workspace: { currency: 'EUR' },
  });
  await settingsKeeper.keep(makeShared({ blockedLimit: 9 }));
  assert.deepEqual(saved, [[{ ...makeShared({ blockedLimit: 9 }), workspace: { currency: 'EUR' } }, 4]]);
});

void test('a change Vikha does not keep is refused, naming the parts, and nothing is sent or reported', async () => {
  const { keeper, saved, reported, sent } = await opened(makeWorkspaceView(), makeShared());
  const next = { ...shownBy(keeper), name: 'Lumen', team: [], statuses: { Ideas: 'backlog' as const } };
  await assert.rejects(keeper.save(next, WHY), {
    name: 'NotKeptError',
    message: 'Vikha does not keep a change to these settings here: statuses, team',
  });
  assert.deepEqual([saved, reported.reports, sent], [[], [], []]);
});

void test('turning the AI on alone is refused too: it needs the workspace’s key, which Vikha does not keep', async () => {
  const { keeper, saved } = await opened(makeWorkspaceView(), makeShared());
  const next = { ...shownBy(keeper), ai: { on: true, provider: 'anthropic' as const } };
  await assert.rejects(keeper.save(next, WHY), { message: 'Vikha does not keep a change to these settings here: ai' });
  assert.deepEqual(saved, []);
});

void test('a change to what the copy’s environment sets is refused, naming it, and nothing is sent', async () => {
  const { keeper, sent, saved } = await opened(makeWorkspaceView({ fixed: ['timezone'] }), makeShared());
  await assert.rejects(keeper.save({ ...shownBy(keeper), tz: 'Europe/Warsaw' }, WHY), {
    name: 'NotKeptError',
    message: 'The copy’s environment sets these settings; change them there: timezone',
  });
  assert.deepEqual([sent, saved], [[], []]);
});

void test('a save the server refuses rejects with its reason and is not reported; another failure is', async () => {
  const refused = await opened(makeWorkspaceView(), makeShared(), { server: new RequestRefusedError('Not yours') });
  const failing = await opened(makeWorkspaceView(), makeShared(), { server: new Error('HTTP 502') });
  const next = (keeper: WorkspaceSetupKeeper) => ({ ...shownBy(keeper), name: 'Lumen Works' });
  await assert.rejects(refused.keeper.save(next(refused.keeper), WHY), { message: 'Not yours' });
  await assert.rejects(failing.keeper.save(next(failing.keeper), WHY), { message: 'HTTP 502' });
  assert.deepEqual(
    [refused.reported.reports, failing.reported.reports, refused.saved, refused.keeper.shown()?.name],
    [[], [['HTTP 502', { action: 'save the workspace’s settings' }]], [], 'Acme'],
  );
});

void test('a settings save that fails rejects and is reported; one refused as stale rejects and is not', async () => {
  const failing = await opened(makeWorkspaceView(), makeShared(), { settings: new Error('HTTP 500') });
  const stale = await opened(makeWorkspaceView(), makeShared(), {
    settings: new ConflictError('The settings changed'),
  });
  const next = (keeper: WorkspaceSetupKeeper) => ({ ...shownBy(keeper), currency: 'EUR' });
  await assert.rejects(failing.keeper.save(next(failing.keeper), WHY), /HTTP 500/u);
  await assert.rejects(stale.keeper.save(next(stale.keeper), WHY), { conflict: true });
  assert.deepEqual(
    [failing.reported.reports, stale.reported.reports],
    [[['HTTP 500', { action: 'save the workspace’s settings' }]], []],
  );
});

void test('no workspace, or a person who may not see its settings: no window, and a save is refused', async () => {
  const { keeper } = await opened(null, makeShared());
  assert.equal(keeper.shown(), null);
  await assert.rejects(keeper.save(setupOfNothing(), WHY), /The workspace’s settings were not read/u);
});

void test('a read that fails is reported and leaves no window', async () => {
  const reported = reporter();
  const keeper = new WorkspaceSetupKeeper(views(new Error('HTTP 502'), [], makeWorkspaceView()), {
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
    jira: { site: '', email: '', tokenSet: false, projects: [] },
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

void test('#410 AC1: a refusal of the tracker’s check is the person’s to read, any other failure is reported too', async () => {
  const settings = new SettingsKeeper(storeAt4(null).s);
  const failing = async (failure: Error) => {
    const kept = reporter();
    const server = { ...views(makeWorkspaceView(), [], failure), seenBy: () => Promise.reject(failure) };
    const keeper = new WorkspaceSetupKeeper(server, { settings, reporter: kept });
    const asked = { site: 'https://acme.example', email: makeEmail('pm'), token: null };
    await assert.rejects(keeper.checkTracker(asked), failure);
    return kept.reports;
  };
  const refused = new RequestRefusedError('The tracker did not answer. Try again');
  const told = [['HTTP 500', { action: 'test the tracker’s connection' }]];
  assert.deepEqual([await failing(refused), await failing(new Error('HTTP 500'))], [[], told]);
});
