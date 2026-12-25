// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as GanttApp's props: the setup and its save while the person may see them, nothing (so no
 * entry in the workspace's menu) while they may not.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceWhy } from '@vikha/domain';
import type { WorkspaceSetup } from '../../../../design-system/index.d.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { WorkspaceSetupKeeper } from '../../../src/application/workspaceSetup.ts';
import { openSetup, workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { makeSettingsServer } from '../../settingsServer.ts';
import { makeOffered, makeTrackerSeen, makeWorkspaceView } from '../../settingUp.ts';

void test('the setup goes to GanttApp with the save that keeps it, with why and not who, the saved setup handed back', async () => {
  const saved: [WorkspaceSetup, WorkspaceWhy][] = [];
  const shown = setupOf(makeWorkspaceView(), null);
  const props = workspaceSetupProps(shown, (next, why) => {
    saved.push([next, why]);
    return Promise.resolve({ ...next, currency: 'EUR' });
  });
  const change = { action: 'workspace.edit' as const, by: 'dev-1', comment: 'Euros now', summary: 'Currency: EUR' };
  const after = await props.onWorkspaceSave?.(shown, change);
  assert.deepEqual(
    [props.workspaceSetup?.name, saved, after?.currency],
    ['Acme', [[shown, { comment: 'Euros now', summary: 'Currency: EUR' }]], 'EUR'],
  );
});

void test('no setup leaves GanttApp without the workspace’s settings, so its menu has no entry', () => {
  assert.deepEqual(
    workspaceSetupProps(null, () => Promise.reject(new Error('unused'))),
    {},
  );
});

void test('the page has no window before its first read, then the setup read, then the one its save left', async () => {
  const views = {
    read: () => Promise.resolve(makeWorkspaceView()),
    save: () => Promise.resolve(makeWorkspaceView({ name: 'Lumen Works' })),
    seenBy: () => Promise.reject(new Error('unused')),
    clearExample: () => Promise.reject(new Error('unused')),
  };
  const settings = new SettingsKeeper(makeSettingsServer().store);
  await settings.read();
  const window = openSetup(new WorkspaceSetupKeeper(views, { settings, reporter: reporter() }), reporter());
  const before = window.props();
  await window.opened;
  const { workspaceSetup, onWorkspaceSave } = window.props();
  const shown = workspaceSetup ?? setupOf(makeWorkspaceView(), null);
  const change = { action: 'workspace.edit' as const, by: 'dev-1', comment: '', summary: 'Name: Lumen Works' };
  await onWorkspaceSave?.({ ...shown, name: 'Lumen Works' }, change);
  assert.deepEqual([before, shown.name, window.props().workspaceSetup?.name], [{}, 'Acme', 'Lumen Works']);
});

void test('#427 AC1: connecting the team’s calendar is offered where the copy can, and gives what the account offers', async () => {
  const settings = new SettingsKeeper(makeSettingsServer().store);
  await settings.read();
  const propsWhere = async (connectsCalendar: boolean) => {
    const views = {
      read: () => Promise.resolve(makeWorkspaceView({ connectsCalendar })),
      save: () => Promise.reject(new Error('unused')),
      seenBy: () => Promise.reject(new Error('unused')),
      clearExample: () => Promise.reject(new Error('unused')),
    };
    const keeper = new WorkspaceSetupKeeper(views, { settings, reporter: reporter() });
    const window = openSetup(keeper, reporter(), { letIn: () => Promise.resolve(makeOffered()) });
    await window.opened;
    return window.props();
  };
  const [can, cannot] = [await propsWhere(true), await propsWhere(false)];
  assert.deepEqual([await can.onTeamCalendar?.(), 'onTeamCalendar' in cannot], [makeOffered(), false]);
});

void test('#410 AC1: testing the connection asks the tracker with what is typed, and gives its projects to choose from', async () => {
  const settings = new SettingsKeeper(makeSettingsServer().store);
  await settings.read();
  const asked: unknown[] = [];
  const views = {
    read: () => Promise.resolve(makeWorkspaceView()),
    save: () => Promise.reject(new Error('unused')),
    seenBy: (account: unknown) => (asked.push(account), Promise.resolve(makeTrackerSeen())),
    clearExample: () => Promise.reject(new Error('unused')),
  };
  const window = openSetup(new WorkspaceSetupKeeper(views, { settings, reporter: reporter() }), reporter());
  const isOffered = 'onTestJira' in window.props();
  await window.opened;
  const typed = { site: 'https://acme.example', email: makeEmail('pm') };
  const { onTestJira } = window.props();
  const seen = await onTestJira?.({ ...typed, token: 'typed-1' });
  await onTestJira?.({ ...typed, token: '' });
  await onTestJira?.(typed);
  const kept = { ...typed, token: null };
  assert.deepEqual([isOffered, seen, asked], [false, makeTrackerSeen(), [{ ...typed, token: 'typed-1' }, kept, kept]]);
});
