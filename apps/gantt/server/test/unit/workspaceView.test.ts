// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings as the copy runs on them: none in an empty copy, the tracker's own shape when it has one. */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { workspaceView } from '../../src/application/workspaceView.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { makeFixed, makeWorkspaceDraft, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

test('an empty copy has no workspace to show', async () => {
  assert.equal(await workspaceView((await openCopy()).copy, ROLE_TEMPLATES.owner), null);
});

test('a tracker with its own fields and statuses and no token shows them, and that no token is set, in the team’s default zone', async () => {
  const settings = makeWorkspaceSettings();
  const tracker = {
    ...settings.tracker,
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'In Progress' as const },
  };
  const draft = makeWorkspaceDraft({
    settings: { ...settings, tracker },
    secrets: makeWorkspaceSecrets({ trackerToken: '' }),
  });
  const view = await workspaceView((await openKeptCopy(draft)).copy, ROLE_TEMPLATES.owner);
  assert.deepEqual(
    [view?.tracker.fields, view?.tracker.statuses, view?.tracker.tokenSet, view?.timezone],
    [{ project: 'customfield_1', start: 'customfield_2' }, { Doing: 'In Progress' }, false, 'Europe/Kyiv'],
  );
});

test('what the environment sets is shown as the copy runs on it and named fixed, in the window’s order', async () => {
  const draft = makeWorkspaceDraft({ secrets: makeWorkspaceSecrets({ trackerToken: '' }) });
  const view = await workspaceView((await openKeptCopy(draft, makeFixed())).copy, ROLE_TEMPLATES.owner);
  const { site, email, project, prioritiesPage, tokenSet: isTokenSet } = view?.tracker ?? {};
  assert.deepEqual(
    [site, email, project, prioritiesPage, isTokenSet, view?.calendar, view?.fixed],
    [
      'https://lumen.example',
      'pm@lumen.example',
      'LUMEN',
      '7',
      true,
      'time-off@lumen.example',
      ['site', 'project', 'email', 'token', 'prioritiesPage', 'calendar', 'timezone'],
    ],
  );
});

test('a workspace whose AI and automations were never saved shows none, and nothing fixed', async () => {
  const view = await workspaceView((await openKeptCopy()).copy, ROLE_TEMPLATES.owner);
  assert.deepEqual([view?.ai, view?.automations, view?.fixed], [null, [], []]);
});
