// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker's projects as the database keeps them: what the release before kept is read as it was meant, and what is
 * kept now can still be read by it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { TrackerSettings } from '../../src/domain/workspace.ts';
import { SETTINGS, settingsText } from '../../src/infrastructure/database/keptWorkspace.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The tracker as the release before `projects` reads it: one project, a text it cannot do without. */
const BEFORE = z.object({
  tracker: z.object({ site: z.string(), project: z.string(), email: z.string(), prioritiesPage: z.string() }),
});

/** Acme's tracker read back from what the release before kept: this project, and these fields of the tracker. */
function readFromBefore(project: string, fields?: TrackerSettings['fields']): TrackerSettings {
  const settings = makeWorkspaceSettings();
  const kept = { ...settings, tracker: { ...settings.tracker, projects: undefined, project, fields } };
  return SETTINGS.parse(JSON.parse(JSON.stringify(kept))).tracker;
}

/** The text Acme's settings are kept as, its tracker reading these. */
function keptWith(over: Partial<TrackerSettings>): unknown {
  const settings = makeWorkspaceSettings();
  return JSON.parse(settingsText({ ...settings, tracker: { ...settings.tracker, ...over } }));
}

test('the one project kept before is read as a list of it, a project told by the field the workspace chose where tasks carry it', () => {
  const { projects, way } = readFromBefore('ACME', { project: 'customfield_1', start: 'customfield_2' });
  assert.deepEqual([projects, way], [['ACME'], { by: 'carried', field: 'customfield_1' }]);
});

test('the one project kept before with no fields of its own is told by the usual field', () => {
  assert.deepEqual(readFromBefore('ACME').way, { by: 'carried', field: 'customfield_10044' });
});

test('no project kept before is none chosen, and what a project is stays unsaid', () => {
  assert.deepEqual(readFromBefore(''), { ...makeWorkspaceSettings().tracker, projects: [] });
});

test('the release before reads the first of the projects kept now, and none for every project or none', () => {
  const read = [['ACME', 'LUM'], 'all' as const, []].map(
    (projects) => BEFORE.parse(keptWith({ projects, way: { by: 'own' } })).tracker.project,
  );
  assert.deepEqual(read, ['ACME', '', '']);
});

test('the projects and what a project is are read back as they were kept, whatever is kept beside them', () => {
  const chosen: Partial<TrackerSettings>[] = [
    { projects: ['LUM', 'ACME'] },
    { projects: 'all', way: { by: 'own' } },
    { projects: ['ACME'], way: { by: 'field', field: 'customfield_1' } },
    { projects: ['ACME'], way: { by: 'carried', field: 'customfield_1' } },
    { projects: [] },
  ];
  const { tracker } = makeWorkspaceSettings();
  assert.deepEqual(
    chosen.map((over) => SETTINGS.parse(keptWith(over)).tracker),
    chosen.map((over) => ({ ...tracker, ...over })),
  );
});

test('a key kept before in small letters is read in capitals', () => {
  assert.deepEqual(readFromBefore('acme').projects, ['ACME']);
});
