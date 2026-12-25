// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's environment and its workspace: the first workspace is drafted from the environment's values, and the
 * kept workspace fills what the environment leaves unset, a value set there winning.
 */
import assert from 'node:assert/strict';
import type { TrackerProjects } from '@vikha/domain';
import { test } from 'vitest';
import {
  accountOf,
  DEFAULT_PLACES,
  draftOf,
  envFor,
  envWith,
  portOf,
  shapeFor,
  siteOf,
} from '../../src/environment.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceDraft, makeWorkspaceEnv, makeWorkspaceSettings } from '../workspaces.ts';

test("the first workspace takes today's tracker, account, priorities page and calendar from the environment", () => {
  const { settings, ...draft } = draftOf(makeWorkspaceEnv());
  const { fields, statuses, ...tracker } = settings.tracker;
  assert.deepEqual(
    [{ ...draft, settings: { ...settings, tracker } }, fields, statuses?.['Ready For QA']],
    [
      makeWorkspaceDraft({ name: 'Workspace' }),
      { project: 'customfield_10044', start: 'customfield_10015' },
      'In Review',
    ],
  );
});

test('the account named the older way and the secret calendar address are taken too', () => {
  const env = {
    CONFLUENCE_EMAIL: makeEmail('pm'),
    CONFLUENCE_TOKEN: 'token-2',
    TIME_OFF_ICS_URL: 'https://cal.example/x.ics',
  };
  const { settings, secrets } = draftOf(env);
  assert.deepEqual(
    [settings.tracker.email, secrets],
    ['pm@acme.example', { trackerToken: 'token-2', timeOffAddress: 'https://cal.example/x.ics' }],
  );
});

test('an environment that sets nothing drafts a workspace that connects to nothing', () => {
  assert.deepEqual(draftOf({}), {
    name: 'Workspace',
    settings: {
      tracker: { site: '', projects: [], email: '', prioritiesPage: '', ...USUAL_SHAPE },
      timeOff: { calendarId: '' },
    },
    secrets: { trackerToken: '', timeOffAddress: '' },
  });
});

test('the kept workspace fills every value the environment leaves unset or empty', () => {
  const env = envWith({ JIRA_PROJECT: '', PORT: '8080' }, { id: 'w-1', address: 'acme', ...makeWorkspaceDraft() });
  assert.deepEqual(env, {
    PORT: '8080',
    ATLASSIAN_SITE: 'https://acme.example',
    JIRA_PROJECT: 'ACME',
    ATLASSIAN_EMAIL: 'pm@acme.example',
    ATLASSIAN_API_TOKEN: 'token-1',
    PRIORITIES_PAGE_ID: '42',
    TIME_OFF_CALENDAR_ID: 'time-off@acme.example',
    TIME_OFF_ICS_URL: '',
  });
});

test('a value the environment sets wins over the kept one, the older names included', () => {
  const given = { JIRA_PROJECT: 'LUMEN', CONFLUENCE_EMAIL: makeEmail('ops'), CONFLUENCE_TOKEN: 'token-9' };
  const env = envWith(given, { id: 'w-1', address: 'acme', ...makeWorkspaceDraft() });
  assert.deepEqual(
    [env['JIRA_PROJECT'], env['ATLASSIAN_EMAIL'], env['ATLASSIAN_API_TOKEN']],
    ['LUMEN', 'ops@acme.example', 'token-9'],
  );
});

test('a site, a priorities page and a calendar the environment sets win over the kept ones', () => {
  const given = {
    ATLASSIAN_SITE: 'https://lumen.example',
    PRIORITIES_PAGE_ID: '7',
    TIME_OFF_CALENDAR_ID: 'lumen-off',
    TIME_OFF_ICS_URL: 'https://cal.example/lumen.ics',
  };
  const env = envWith(given, { id: 'w-1', address: 'acme', ...makeWorkspaceDraft() });
  assert.deepEqual(
    [env['ATLASSIAN_SITE'], env['PRIORITIES_PAGE_ID'], env['TIME_OFF_CALENDAR_ID'], env['TIME_OFF_ICS_URL']],
    ['https://lumen.example', '7', 'lumen-off', 'https://cal.example/lumen.ics'],
  );
});

test('JIRA_PROJECT takes several projects between commas: drafted, run on and read as a list', () => {
  const given = makeWorkspaceEnv({ JIRA_PROJECT: 'Acme, lum' });
  const kept = { id: 'w-1', address: 'acme', ...makeWorkspaceDraft() };
  assert.deepEqual(
    [draftOf(given).settings.tracker.projects, envWith(given, kept)['JIRA_PROJECT'], accountOf(given)?.projects],
    [['ACME', 'LUM'], 'ACME,LUM', ['ACME', 'LUM']],
  );
});

test('the projects a workspace keeps, every one too, are read where the environment names none', () => {
  const read = (projects: TrackerProjects): TrackerProjects | undefined => {
    const tracker = { ...makeWorkspaceSettings().tracker, projects };
    const draft = makeWorkspaceDraft({ settings: makeWorkspaceSettings({ tracker }) });
    return accountOf(envWith({ JIRA_PROJECT: ' , ' }, { id: 'w-1', address: 'acme', ...draft }))?.projects;
  };
  assert.deepEqual([read(['LUM', 'ACME']), read('all'), read([])], [['ACME', 'LUM'], 'all', undefined]);
});

test('the tracker site loses every slash at its end', () => {
  assert.deepEqual(
    [siteOf({ ATLASSIAN_SITE: 'https://acme.example//' }), siteOf({ ATLASSIAN_SITE: 'https://acme.example/x' })],
    ['https://acme.example', 'https://acme.example/x'],
  );
});

test("the copy's files are in the image's mounts unless the environment names other places", () => {
  assert.deepEqual(DEFAULT_PLACES, {
    data: '/data',
    team: '/team/config.toml',
    payments: '/finance/payments.json',
  });
});

test("a workspace drafted from the environment, or one that does not say, runs with the environment's values winning", () => {
  const given = { ...makeWorkspaceEnv({ JIRA_PROJECT: 'LUMEN' }), PORT: '8080' };
  const workspace = {
    id: 'w-1',
    address: 'acme',
    ...makeWorkspaceDraft({ settings: makeWorkspaceSettings({ origin: 'environment' }) }),
  };
  assert.deepEqual(
    [
      envFor(given, workspace)['JIRA_PROJECT'],
      envFor(given, { id: 'w-1', address: 'acme', ...makeWorkspaceDraft() })['JIRA_PROJECT'],
    ],
    ['LUMEN', 'LUMEN'],
  );
});

test("a demo runs with its own settings only: none of the environment's tracker, account or calendar", () => {
  const given = { ...makeWorkspaceEnv(), CONFLUENCE_EMAIL: makeEmail('ops'), CONFLUENCE_TOKEN: 't', PORT: '8080' };
  const tracker = { site: '', projects: [], email: '', prioritiesPage: '' };
  const settings = makeWorkspaceSettings({ origin: 'demo', tracker, timeOff: { calendarId: '' } });
  const secrets = { trackerToken: '', timeOffAddress: '' };
  assert.deepEqual(
    envFor(
      { ...given, TIME_OFF_ICS_URL: 'https://cal.example/x.ics' },
      { id: 'w-2', address: 'demo', ...makeWorkspaceDraft({ settings, secrets }) },
    ),
    {
      PORT: '8080',
      ATLASSIAN_SITE: '',
      JIRA_PROJECT: '',
      ATLASSIAN_EMAIL: '',
      ATLASSIAN_API_TOKEN: '',
      PRIORITIES_PAGE_ID: '',
      TIME_OFF_CALENDAR_ID: '',
      TIME_OFF_ICS_URL: '',
    },
  );
});

test("an empty copy runs with none of the environment's names of a workspace's settings", () => {
  assert.deepEqual(
    envFor({ ...makeWorkspaceEnv(), TIME_OFF_ICS_URL: 'https://cal.example/x.ics', PORT: '8080' }, null),
    {
      PORT: '8080',
    },
  );
});

test("the tracker's shape is the workspace's, and the usual one in an empty copy", () => {
  const fields = { project: 'customfield_1', start: 'customfield_2' };
  const tracker = { ...makeWorkspaceSettings().tracker, fields };
  const workspace = {
    id: 'w-1',
    address: 'acme',
    ...makeWorkspaceDraft({ settings: makeWorkspaceSettings({ tracker }) }),
  };
  assert.deepEqual([shapeFor(workspace).fields, shapeFor(null)], [fields, USUAL_SHAPE]);
});

test('the server listens on the port the environment names, else on 8080', () => {
  assert.deepEqual([portOf({ PORT: '9123' }), portOf({}), portOf({ PORT: '' })], [9123, 8080, 8080]);
});
