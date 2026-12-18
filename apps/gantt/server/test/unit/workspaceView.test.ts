// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings as the copy runs on them: none in an empty copy, the tracker's own shape when it has one. */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { workspaceView } from '../../src/application/workspaceView.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { makeWorkspaceDraft, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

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
