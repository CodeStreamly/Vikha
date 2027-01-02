// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The services under «Connections» in the workspace's settings (#435): the vendored settings page itself, drawn with
 * the setup the page gives it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceView } from '@vikha/domain';
import { setupOf } from '../../../src/application/setupParts.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan } from '../../fixtures.ts';
import { makeTeamCalendar, makeWorkspaceView } from '../../settingUp.ts';

const design = await openDesignSystem();

/** A tracker with no part of its account kept, and one whose every question is answered. */
const NONE = { site: '', email: '', projects: [], tokenSet: false };
const ANSWERED = {
  fields: { project: 'customfield_1', start: 'customfield_2' },
  statuses: { Doing: 'In Progress' as const },
};

/** The settings' menu, open on this part, of the workspace held so, its tracker as said. */
function menu(part: string, tracker: Partial<WorkspaceView['tracker']> = {}, view = makeWorkspaceView()): string[] {
  const { window, menu: read } = makeDrawnWindow(design, `portfolio?setup=workspace:${part}`);
  const setup = setupOf({ ...view, tracker: { ...view.tracker, ...tracker } }, null);
  const workspace = workspaceSetupProps(setup, () => Promise.reject(new Error('unused')));
  mountPage({ ...makePageDeps(window), workspace: () => workspace })({ plan: plan(), strip: '', state: 'ready' }, {});
  return read();
}

void test('AC1, AC2: a connected tracker is under Connections, one not connected is not, and no section is added', () => {
  assert.deepEqual(
    [menu('connections', ANSWERED), menu('connections', NONE)],
    [
      ['Workspace', 'People', 'Tasks', 'Connections*', 'Jira', 'AI and agents', 'Rules and automations', 'System'],
      ['Workspace', 'People', 'Tasks', 'Connections*', 'AI and agents', 'Rules and automations', 'System'],
    ],
  );
});

void test('a calendar the time off is read from is no service of the workspace’s: it has no page under Connections', () => {
  const held = makeWorkspaceView({ teamCalendar: makeTeamCalendar() });
  assert.deepEqual(menu('connections', ANSWERED, held).slice(3, 6), ['Connections*', 'Jira', 'AI and agents']);
});

void test('AC2: a tracker whose key is not kept yet is not under Connections', () => {
  assert.equal(menu('connections', { ...ANSWERED, tokenSet: false }).includes('Jira'), false);
});

void test('AC3: on a service’s page the menu marks it', () => {
  assert.equal(menu('jira', ANSWERED)[4], 'Jira*');
});

void test('AC4: a tracker with no project chosen is marked, on Connections while it is folded', () => {
  const unpicked = { ...ANSWERED, projects: [] };
  const [folded, open] = [menu('workspace', unpicked), menu('connections', unpicked)];
  assert.deepEqual([folded[3], open.slice(3, 5)], ['ConnectionsNot filled in', ['Connections*', 'JiraNot filled in']]);
});

void test('a tracker’s fields and statuses nobody has read yet are neither shown nor marked as left to answer', () => {
  assert.deepEqual(menu('connections').slice(3, 5), ['Connections*', 'Jira']);
});

void test('AC5: the first setup with the tracker has one step for it, with tasks in Vikha none', () => {
  const { steps } = design.GanttSetup;
  assert.deepEqual(
    [steps('jira'), steps('vikha')],
    [
      ['workspace', 'source', 'jira', 'team', 'extras'],
      ['workspace', 'source', 'team', 'extras'],
    ],
  );
});
