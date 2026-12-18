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
  makeKey,
  makeTeamToml,
  makeWorkspaceDraft,
  makeWorkspaceEnv,
  makeWorkspaceSecrets,
  makeWorkspaceSettings,
} from '../workspaces.ts';

test("Acme's settings name its tracker, project, account, priorities page and calendar", () => {
  assert.deepEqual(makeWorkspaceSettings(), {
    tracker: { site: 'https://acme.example', project: 'ACME', email: 'pm@acme.example', prioritiesPage: '42' },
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
