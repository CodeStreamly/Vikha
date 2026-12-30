// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one project a page open from before the choice of several sends (#410): it changes the choice only when it says
 * another project than those running.
 */
import assert from 'node:assert/strict';
import type { TrackerProjects } from '@vikha/domain';
import { test } from 'vitest';
import { settingsSaved } from '../../src/domain/workspaceChange.ts';
import type { Fixed } from '../../src/domain/settingsRunning.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWindowLeft, makeWorkspaceSettings } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsOn } from '../rights.ts';

/** Acme's workspace reading these projects. */
function makeReading(projects: TrackerProjects): Workspace {
  const settings = makeWorkspaceSettings();
  return makeKeptWorkspace({ settings: { ...settings, tracker: { ...settings.tracker, projects } } });
}

/** The save of a page from before: its window as it was opened but for this project, and the site when given. */
function makeSentBefore(project: string, site = makeWindowLeft().tracker.site): ReturnType<typeof makeWindowLeft> {
  const window = makeWindowLeft();
  const projects = project === '' ? [] : [project];
  return { ...window, tracker: { ...window.tracker, site, projects, ...{ project } }, token: 'typed-1' };
}

/** The projects kept after that page's save over a workspace that reads these. */
function keptAfter(running: TrackerProjects, project: string, site?: string): TrackerProjects {
  const edit = settingsSaved(makeSentBefore(project, site), makeEmail('pat'), { rights: OWNERS_RIGHTS, given: null });
  return edit(makeReading(running), {}).settings.tracker.projects;
}

test.each<[TrackerProjects, string, TrackerProjects]>([
  [['ACME', 'LUM'], 'ACME', ['ACME', 'LUM']],
  [['LUM', 'ACME'], 'ACME', ['LUM', 'ACME']],
  ['all', '', 'all'],
  ['all', 'ACME', 'all'],
  [[], '', []],
  [['ACME'], '', []],
  [['ACME', 'LUM'], '', []],
  [['ACME', 'LUM'], 'WEB', ['WEB']],
  [[], 'ACME', ['ACME']],
])('over %j, one project sent as «%s» leaves %j', (running, project, after) => {
  assert.deepEqual(keptAfter(running, project), after);
});

test('on another site the one project sent is the choice, whatever ran before', () => {
  const lumen = 'https://lumen.example';
  assert.deepEqual(
    [keptAfter(['ACME', 'LUM'], 'ACME', lumen), keptAfter('all', '', lumen), keptAfter('all', 'ACME', lumen)],
    [['ACME'], [], ['ACME']],
  );
});

test.each([
  ['ACME,LUM', 'ACME'],
  ['*', ''],
  ['*', 'ACME'],
])(
  'projects the environment sets as %s are not touched by one sent as «%s», and the kept ones stay',
  (text, project) => {
    const fixed: Fixed = { project: text };
    const edit = settingsSaved({ ...makeSentBefore(project), name: 'Lumen' }, makeEmail('pat'), {
      rights: OWNERS_RIGHTS,
      given: null,
    });
    const saved = edit(makeReading(['WEB']), fixed);
    assert.deepEqual([saved.name, saved.settings.tracker.projects], ['Lumen', ['WEB']]);
  },
);

test.each<[TrackerProjects, string]>([
  [['ACME', 'LUM'], 'ACME'],
  ['all', ''],
])('one who sees some projects saves their automations over %j with one project sent as «%s»', (running, project) => {
  const sent = { ...makeSentBefore(project), token: null };
  const edit = settingsSaved(sent, makeEmail('omar'), { rights: rightsOn(['acmewebsite']), given: null });
  assert.deepEqual(edit(makeReading(running), {}).settings.tracker.projects, running);
});

test('a list sent is the choice, over every project too', () => {
  const window = makeWindowLeft();
  const sent = { ...window, tracker: { ...window.tracker, projects: ['ACME'] } };
  const edit = settingsSaved(sent, makeEmail('pat'), { rights: OWNERS_RIGHTS, given: null });
  assert.deepEqual(edit(makeReading('all'), {}).settings.tracker.projects, ['ACME']);
});
