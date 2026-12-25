// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the copy's environment sets for its workspace: each name it sets, and the time zone while the team file is
 * there, for a workspace drafted from it only.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { fixedBy } from '../../src/environment.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { FIXTURES } from '../support.ts';
import { makeWorkspaceEnv, makeWorkspaceSettings } from '../workspaces.ts';

test('a workspace drafted from the environment has every value the environment sets fixed, with that value', () => {
  const env = { ...makeWorkspaceEnv(), TEAM_FILE: '/nowhere/config.toml' };
  assert.deepEqual(fixedBy(env, makeKeptWorkspace()), {
    site: 'https://acme.example',
    project: 'ACME',
    email: 'pm@acme.example',
    token: 'token-1',
    prioritiesPage: '42',
    calendar: 'time-off@acme.example',
  });
});

test('a value the environment leaves empty is not fixed, and the team file fixes the time zone', () => {
  const env = { ATLASSIAN_SITE: '', JIRA_PROJECT: 'ACME', TEAM_FILE: `${FIXTURES}config.toml` };
  assert.deepEqual(fixedBy(env, makeKeptWorkspace()), { project: 'ACME', timezone: 'Europe/Kyiv' });
});

test('several projects are named between commas, the spaces around them dropped; commas alone name none', () => {
  const fixed = (keys: string): string | undefined =>
    fixedBy({ JIRA_PROJECT: keys, TEAM_FILE: '/nowhere/config.toml' }, makeKeptWorkspace()).project;
  assert.deepEqual([fixed('LUM , ACME'), fixed(' ACME '), fixed(' , ')], ['ACME,LUM', 'ACME', undefined]);
});

test('a demo and an empty copy have nothing fixed, whatever the environment sets', () => {
  const env = { ...makeWorkspaceEnv(), TEAM_FILE: `${FIXTURES}config.toml` };
  const demo = makeKeptWorkspace({ settings: makeWorkspaceSettings({ origin: 'demo' }) });
  assert.deepEqual([fixedBy(env, demo), fixedBy(env, null)], [{}, {}]);
});
