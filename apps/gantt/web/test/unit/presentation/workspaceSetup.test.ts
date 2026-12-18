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
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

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
