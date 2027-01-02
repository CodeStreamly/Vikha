// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings as the copy runs on them: none in an empty copy, the tracker's own shape when it has one. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { workspaceView } from '../../src/application/workspaceView.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { SEEN } from '../changingRoles.ts';
import { makeSeedTeam, openCopy, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeFixed, makeWorkspaceDraft, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsBy } from '../rights.ts';

/** The copy's owner, asking on a copy without sign-in. */
const OWNER = { rights: OWNERS_RIGHTS, email: null };

test('an empty copy has no workspace to show', async () => {
  assert.equal(await workspaceView((await openCopy()).copy, OWNER), null);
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
  const view = await workspaceView((await openKeptCopy(draft)).copy, OWNER);
  assert.deepEqual(
    [view?.tracker.fields, view?.tracker.statuses, view?.tracker.tokenSet, view?.timezone],
    [{ project: 'customfield_1', start: 'customfield_2' }, { Doing: 'In Progress' }, false, 'Europe/Kyiv'],
  );
});

test('what the environment sets is shown as the copy runs on it and named fixed, in the window’s order', async () => {
  const draft = makeWorkspaceDraft({ secrets: makeWorkspaceSecrets({ trackerToken: '' }) });
  const view = await workspaceView((await openKeptCopy(draft, makeFixed())).copy, OWNER);
  const { site, email, projects, prioritiesPage, tokenSet: isTokenSet } = view?.tracker ?? {};
  assert.deepEqual(
    [site, email, projects, prioritiesPage, isTokenSet, view?.fixed],
    [
      'https://lumen.example',
      'pm@lumen.example',
      ['LUMEN'],
      '7',
      true,
      ['site', 'project', 'email', 'token', 'prioritiesPage', 'timezone'],
    ],
  );
});

test('a workspace whose AI and automations were never saved shows none, and nothing fixed', async () => {
  const view = await workspaceView((await openKeptCopy()).copy, OWNER);
  assert.deepEqual([view?.ai, view?.automations, view?.fixed], [null, [], []]);
});

test('#377: a person of the team is shown by their address, and one known by a name by none, as one without any', async () => {
  const person = [
    { name: 'Dana', account: 'dev-1', email: makeEmail() },
    { name: 'Ola', account: 'ola-1', email: nameEmail('Ola') },
    { name: 'Lee', account: 'dev-2' },
  ];
  const view = await workspaceView(
    (await openKeptCopy({ settings: makeWorkspaceSettings({ team: { person } }) })).copy,
    OWNER,
  );
  assert.deepEqual(view?.team, [
    { id: 'dev-1', name: 'Dana', email: 'dana@acme.example' },
    { id: 'ola-1', name: 'Ola', email: '' },
    { id: 'dev-2', name: 'Lee', email: '' },
  ]);
});

test('one who sees neither the settings nor the people is told of nobody on the team', async () => {
  const { copy } = await openKeptCopy({ settings: makeWorkspaceSettings({ team: makeSeedTeam() }) });
  const rights = rightsBy({ id: 'R-1', name: 'Reader', can: { plan: SEEN } }, { projects: [], people: [] });
  const views = await Promise.all(
    [rights, OWNERS_RIGHTS].map((asking) => workspaceView(copy, { ...OWNER, rights: asking })),
  );
  assert.deepEqual(
    views.map((view) => view?.team.length),
    [0, 2],
  );
});
