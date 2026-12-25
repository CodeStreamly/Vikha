// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace factories of `test/workspaces.ts`: their defaults written out, a fresh object on every call, an
 * override that changes only its field.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { draftOf } from '../../src/environment.ts';
import {
  makeAutomation,
  makeFixed,
  makeKey,
  makeWorkspaceChange,
  makeTeamToml,
  makeWindowLeft,
  makeWorkspaceDraft,
  makeWorkspaceEnv,
  makeWorkspaceSecrets,
  makeWorkspaceSettings,
} from '../workspaces.ts';

test("Acme's settings name its tracker, project, account, priorities page and calendar", () => {
  assert.deepEqual(makeWorkspaceSettings(), {
    tracker: { site: 'https://acme.example', projects: ['ACME'], email: 'pm@acme.example', prioritiesPage: '42' },
    timeOff: { calendarId: 'time-off@acme.example' },
  });
});

test("Acme's tokens are a tracker token and no calendar address", () => {
  assert.deepEqual(makeWorkspaceSecrets(), { trackerToken: 'token-1', timeOffAddress: '' });
});

test('a workspace draft is Acme with its settings and tokens, fresh on every call', () => {
  const draft = makeWorkspaceDraft();
  assert.deepEqual(
    [draft, draft === makeWorkspaceDraft(), draft.settings === makeWorkspaceDraft().settings],
    [{ name: 'Acme', settings: makeWorkspaceSettings(), secrets: makeWorkspaceSecrets() }, false, false],
  );
});

test('an override changes only its field', () => {
  assert.deepEqual(makeWorkspaceDraft({ name: 'Lumen Works' }), { ...makeWorkspaceDraft(), name: 'Lumen Works' });
});

test('a key is 32 bytes of the byte given', () => {
  assert.deepEqual([makeKey().length, makeKey(1)[31], makeKey()[0]], [32, 1, 7]);
});

test('the draft the environment gives has the shape the factory gives', () => {
  assert.deepEqual(Object.keys(draftOf({})), Object.keys(makeWorkspaceDraft()));
});

test("Acme's environment names its six settings, and an override changes only its own", () => {
  assert.deepEqual(
    [Object.keys(makeWorkspaceEnv()).length, makeWorkspaceEnv({ JIRA_PROJECT: 'LUMEN' })],
    [6, { ...makeWorkspaceEnv(), JIRA_PROJECT: 'LUMEN' }],
  );
});

test("Acme's team is Dana in Kyiv's time, and an override changes only its field", () => {
  assert.deepEqual(
    [makeTeamToml().timezone, makeTeamToml().person?.[0]?.account, makeTeamToml({ timezone: 'UTC' })],
    ['Europe/Kyiv', 'dev-1', { ...makeTeamToml(), timezone: 'UTC' }],
  );
});

test('a save moves the workspace to Lumen Works in Warsaw, fresh on every call, an override changing only its field', () => {
  const change = makeWorkspaceChange();
  assert.deepEqual(
    [change.name, change.tracker.site, change.token, change.timezone, change === makeWorkspaceChange()],
    ['Lumen Works', 'https://lumen.example', null, 'Europe/Warsaw', false],
  );
  assert.deepEqual(makeWorkspaceChange({ token: 'token-2' }), { ...makeWorkspaceChange(), token: 'token-2' });
});

test("a window left as it was opened sends Acme's own settings and no token, an override changing only its field", () => {
  const { tracker, calendar, holidays, ...rest } = makeWindowLeft();
  assert.deepEqual(
    [rest.name, tracker, calendar, rest.timezone, holidays, rest.token, rest.address],
    [
      'Acme',
      { ...makeWorkspaceSettings().tracker, fields: null, statuses: null },
      ...['time-off@acme.example', 'Europe/Kyiv', { country: 'none', off: [], own: [] }, null, null],
    ],
  );
  assert.deepEqual(makeWindowLeft({ name: 'Lumen Works' }), { ...makeWindowLeft(), name: 'Lumen Works' });
});

test('an automation is a weekly report for every project, and an override changes only its field', () => {
  assert.deepEqual(
    [makeAutomation().trigger, makeAutomation().project, makeAutomation({ on: false })],
    ['weekly', null, { ...makeAutomation(), on: false }],
  );
});

test('the fixed environment sets every part as Lumen Works runs, and an override changes only its own', () => {
  assert.deepEqual(
    [Object.keys(makeFixed()).length, makeFixed().timezone, makeFixed({ project: 'ACME' })],
    [7, 'Europe/Warsaw', { ...makeFixed(), project: 'ACME' }],
  );
});
