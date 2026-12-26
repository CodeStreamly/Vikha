// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the owner alone does in the workspace's settings (#386, #381): the example it started from deleted there, once,
 * and the workspace itself; offered to nobody else.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceView } from '@vikha/domain';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { WorkspaceSetupKeeper } from '../../../src/application/workspaceSetup.ts';
import { openSetup } from '../../../src/presentation/workspaceSetup.ts';
import { reporter } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { makeSettingsServer } from '../../settingsServer.ts';

/**
 * The settings window of Acme, holding its example, opened by its owner or by a member; the example's delete answers
 * `after`, or fails with it, the workspace's delete keeps the name it was given in `steps`, or fails with `kept`, and
 * the read of the settings fails with `unread` when there is one.
 */
async function openedBy(
  role: 'owner' | 'member',
  answers: { after?: WorkspaceView | Error; kept?: Error; unread?: Error } = {},
) {
  const { after = makeWorkspaceView(), kept, unread } = answers;
  const [steps, reported]: [string[], ReturnType<typeof reporter>] = [[], reporter()];
  const views = {
    read: () => (unread === undefined ? Promise.resolve(makeWorkspaceView({ example: true })) : Promise.reject(unread)),
    save: () => Promise.reject(new Error('unused')),
    seenBy: () => Promise.reject(new Error('unused')),
    clearExample: () => {
      steps.push('clear');
      return after instanceof Error ? Promise.reject(after) : Promise.resolve(after);
    },
  };
  const settings = new SettingsKeeper(makeSettingsServer().store);
  await settings.read();
  const owner = {
    ask: () => Promise.resolve({ last: true }),
    remove: ({ name }: { name: string }) => {
      steps.push(`remove ${name}`);
      return kept === undefined ? Promise.resolve({ ok: true as const }) : Promise.reject(kept);
    },
    redraw: () => void steps.push('redraw'),
  };
  const keeper = new WorkspaceSetupKeeper(views, { settings, reporter: reported });
  const window = openSetup(keeper, reported, { owner: role === 'owner' ? owner : null });
  await window.opened;
  return { window, steps, reports: reported.reports };
}

void test('#386 AC5: the owner deletes the example in one action, and the page is drawn again with no example to delete', async () => {
  const { window, steps } = await openedBy('owner');
  const before = window.props();
  await before.onExampleDelete?.();
  const after = window.props();
  assert.deepEqual(
    [steps, 'onExampleDelete' in after, after.workspaceSetup === before.workspaceSetup],
    [['clear', 'redraw'], false, true],
  );
});

void test('#386 AC5: an example the server does not delete stays offered with the reason; only a failure is reported', async () => {
  const refused = await openedBy('owner', { after: new RequestRefusedError('Only the owner may') });
  const failing = await openedBy('owner', { after: new Error('HTTP 502') });
  await assert.rejects(refused.window.props().onExampleDelete?.() ?? Promise.resolve(), /Only the owner may/u);
  await assert.rejects(failing.window.props().onExampleDelete?.() ?? Promise.resolve(), /HTTP 502/u);
  assert.deepEqual(
    [refused.steps, 'onExampleDelete' in refused.window.props(), refused.reports, failing.reports],
    [['clear'], true, [], [['HTTP 502', { action: 'delete the example' }]]],
  );
});

void test('#386 AC5: an owner whose settings could not be read is offered the workspace’s delete alone', async () => {
  const { window, reports } = await openedBy('owner', { unread: new Error('HTTP 502') });
  assert.deepEqual([Object.keys(window.props()), reports.length], [['onWorkspaceDelete', 'onWorkspaceDeleteAsk'], 1]);
});

void test('#381: the owner deletes the workspace from its settings by its name; a refusal is the form’s to say', async () => {
  const [done, refused] = [await openedBy('owner'), await openedBy('owner', { kept: new Error('Not its name') })];
  const acme = { id: 'ws-1', name: 'Acme' };
  assert.deepEqual([await done.window.props().onWorkspaceDelete?.(acme), done.steps], [{ ok: true }, ['remove Acme']]);
  await assert.rejects(refused.window.props().onWorkspaceDelete?.(acme) ?? Promise.resolve(), /Not its name/u);
});

void test('#752: the owner’s delete asks whether the workspace is the copy’s last', async () => {
  const { window } = await openedBy('owner');
  assert.deepEqual(await window.props().onWorkspaceDeleteAsk?.(), { last: true });
});

void test('#381, #386: a person who is not the owner is offered neither delete', async () => {
  const { window } = await openedBy('member');
  assert.deepEqual(Object.keys(window.props()).sort(), ['onTestJira', 'onWorkspaceSave', 'workspaceSetup']);
});
