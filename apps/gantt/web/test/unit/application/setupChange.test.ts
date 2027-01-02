// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save from the workspace's settings window in the server's words: the tracker, its token, fields and statuses,
 * the AI and the automations; and the settings the copy runs on once the server keeps it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeOf, viewAfter } from '../../../src/application/setupChange.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { makeEmail } from '../../fixtures.ts';
import { makeAutomation, makeTeamCalendar, makeWorkspaceChange, makeWorkspaceView } from '../../settingUp.ts';

void test('the window’s setup as it opened asks for the settings as they run, its usual fields and statuses as none', () => {
  const view = makeWorkspaceView();
  const change = changeOf({ ...setupOf(view, null), name: 'Lumen Works', tz: 'Europe/Warsaw' }, view);
  assert.deepEqual(change, makeWorkspaceChange({ ai: { on: false, provider: 'anthropic' } }));
});

void test('a typed token is sent, an empty one is not, and a project left empty is sent as none', () => {
  const view = makeWorkspaceView();
  const shown = setupOf(view, null);
  const [typed, empty] = [
    changeOf({ ...shown, jira: { ...shown.jira, token: 'token-2', projects: [] } }, view),
    changeOf({ ...shown, jira: { ...shown.jira, token: '' } }, view),
  ];
  assert.deepEqual([typed.token, typed.tracker.projects, empty.token], ['token-2', [], null]);
});

void test('#410 AC1: the projects picked, one, several or all, are sent and shown the same after the save', () => {
  const view = makeWorkspaceView();
  const shown = setupOf(view, null);
  const picks = [[], ['LUMEN'], ['LUMEN', 'ACME'], 'all' as const];
  const changes = picks.map((projects) => changeOf({ ...shown, jira: { ...shown.jira, projects } }, view));
  assert.deepEqual(
    [
      changes.map(({ tracker }) => tracker.projects),
      changes.map((change) => setupOf(viewAfter(view, change), null).jira.projects),
    ],
    [picks, picks],
  );
});

void test('a setup that says nothing of the projects sends none', () => {
  const view = makeWorkspaceView();
  const shown = setupOf(view, null);
  const { projects: _projects, ...unchosen } = shown.jira;
  assert.deepEqual(changeOf({ ...shown, jira: unchosen }, view).tracker.projects, []);
});

void test('a status is sent as its column means, in review too, and one in the backlog is not sent', () => {
  const view = makeWorkspaceView();
  const statuses = {
    ...{ Review: 'review' as const, Doing: 'progress' as const, Shipped: 'done' as const, New: 'todo' as const },
    ...{ Stuck: 'blocked' as const, Dropped: 'canceled' as const, Ideas: 'backlog' as const },
  };
  assert.deepEqual(changeOf({ ...setupOf(view, null), statuses }, view).tracker.statuses, {
    ...{ Review: 'In Review', Doing: 'In Progress', Shipped: 'Done', New: 'To Do' },
    ...{ Stuck: 'Blocked', Dropped: 'Canceled' },
  });
});

void test('a status in review stands in the column of its own, and a save that leaves it there asks nothing new', () => {
  const statuses = { Review: 'In Review' as const, Doing: 'In Progress' as const };
  const view = makeWorkspaceView({ tracker: { ...makeWorkspaceView().tracker, statuses } });
  const shown = setupOf(view, null);
  assert.deepEqual(
    [shown.statuses, changeOf(shown, view).tracker.statuses],
    [{ Review: 'review', Doing: 'progress' }, statuses],
  );
});

void test('the calendars time off is read from are no part of the setup, and any save leaves them as they are', () => {
  const view = makeWorkspaceView({ teamCalendar: makeTeamCalendar() });
  const shown = setupOf(view, null);
  const change = changeOf({ ...shown, name: 'Lumen Works' }, view);
  const { calendar, teamCalendar } = viewAfter(view, change);
  assert.deepEqual(['calendar' in shown, 'teamCalendar' in shown], [false, false]);
  assert.deepEqual([change.calendar, change.teamCalendar], ['time-off@acme.example', null]);
  assert.deepEqual([calendar, teamCalendar], ['time-off@acme.example', makeTeamCalendar()]);
});

void test('the fields are sent when both the server reads are chosen, else as they run', () => {
  const view = makeWorkspaceView();
  const shown = setupOf(view, null);
  const [both, one] = [
    changeOf({ ...shown, fields: { project: 'customfield_1', start: 'customfield_2', due: 'duedate' } }, view),
    changeOf({ ...shown, fields: { project: 'customfield_1', start: null } }, view),
  ];
  assert.deepEqual(
    [both.tracker.fields, one.tracker.fields],
    [{ project: 'customfield_1', start: 'customfield_2' }, null],
  );
});

void test('the AI is sent without the account found by its key, and stays off where it is off', () => {
  const account = { email: makeEmail('pm'), plan: 'team' };
  const ai = { on: true, provider: 'anthropic' as const, account, model: 'opus' as const };
  const [off, on] = [makeWorkspaceView(), makeWorkspaceView({ ai: { on: true, provider: 'anthropic' } })];
  assert.deepEqual(
    [changeOf({ ...setupOf(off, null), ai }, off).ai, changeOf({ ...setupOf(on, null), ai }, on).ai],
    [
      { on: false, provider: 'anthropic', model: 'opus' },
      { on: true, provider: 'anthropic', model: 'opus' },
    ],
  );
});

void test('the automations are sent as the window lists them, none when it lists none', () => {
  const view = makeWorkspaceView();
  const { automations: _none, ...shown } = setupOf(view, null);
  assert.deepEqual(
    [changeOf({ ...shown, automations: [makeAutomation()] }, view).automations, changeOf(shown, view).automations],
    [[makeAutomation()], []],
  );
});

void test('once kept, the copy runs on the change, a token typed making one set', () => {
  const view = makeWorkspaceView({ tracker: { ...makeWorkspaceView().tracker, tokenSet: false } });
  const [typed, left] = [
    viewAfter(view, makeWorkspaceChange({ token: 'token-2', automations: [makeAutomation()] })),
    viewAfter(view, makeWorkspaceChange()),
  ];
  assert.deepEqual(
    [typed.name, typed.timezone, typed.tracker.tokenSet, typed.automations, left.tracker.tokenSet, left.team],
    ['Lumen Works', 'Europe/Warsaw', true, [makeAutomation()], false, view.team],
  );
});

void test('#387: a new address is sent, the one the workspace has is not, and once kept the copy runs at the new one', () => {
  const view = makeWorkspaceView();
  const { address: _address, ...without } = setupOf(view, null);
  const changes = ['lumen', 'acme'].map((address) => changeOf({ ...without, address }, view));
  const asked = [...changes, changeOf(without, view)];
  assert.deepEqual(
    [asked.map((change) => change.address), asked.map((change) => viewAfter(view, change).address)],
    [
      ['lumen', null, null],
      ['lumen', 'acme', 'acme'],
    ],
  );
});
