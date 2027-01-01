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

/** The settings' menu, open on this part, of a workspace whose tracker is so and whose time off is read from this calendar. */
function menu(
  part: string,
  tracker: Partial<WorkspaceView['tracker']> = {},
  held: Pick<WorkspaceView, 'calendar'> & Partial<WorkspaceView> = { calendar: '' },
): string[] {
  const { window, menu: read } = makeDrawnWindow(design, `portfolio?setup=workspace:${part}`);
  const view = makeWorkspaceView();
  const setup = setupOf({ ...view, ...held, tracker: { ...view.tracker, ...tracker } }, null);
  const workspace = workspaceSetupProps(setup, () => Promise.reject(new Error('unused')));
  mountPage({ ...makePageDeps(window), workspace: () => workspace })({ plan: plan(), strip: '', state: 'ready' }, {});
  return read();
}

void test('AC1, AC2: a connected tracker is under Connections, one not connected is not, and no section is added', () => {
  assert.deepEqual(
    [menu('connections', ANSWERED), menu('connections', NONE)],
    [
      ['Workspace', 'People', 'Tasks', 'Connections*', 'Jira', 'AI and agents', 'Rules and automations'],
      ['Workspace', 'People', 'Tasks', 'Connections*', 'AI and agents', 'Rules and automations'],
    ],
  );
});

void test('AC1: the calendar the time off is read from is under Connections, after the tracker', () => {
  assert.deepEqual(menu('connections', ANSWERED, { calendar: 'time-off@acme.example' }).slice(3, 7), [
    'Connections*',
    'Jira',
    'Team calendar',
    'AI and agents',
  ]);
});

void test('#427 AC1: the calendar an account connected is under Connections as the one read from an address is', () => {
  const held = { calendar: '', teamCalendar: makeTeamCalendar() };
  assert.equal(menu('connections', ANSWERED, held)[5], 'Team calendar');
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
