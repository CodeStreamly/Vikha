// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker's projects a save chooses (#410): a list of keys, or every one the account may see; what may not be a key
 * is refused, and a page open from before the choice sends one project.
 */
import assert from 'node:assert/strict';
import type { TrackerProjects } from '@vikha/domain';
import { test } from 'vitest';
import { ZodError } from 'zod';
import { changedWorkspace } from '../../src/domain/workspaceChange.ts';
import type { KeptWay, TrackerSettings } from '../../src/domain/workspace.ts';
import { workspaceSave } from '../../src/interface/workspaceBodies.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeWindowLeft, makeWorkspaceChange, makeWorkspaceSettings } from '../workspaces.ts';

/** The projects read from a save whose tracker says these of them. */
function chosenBy(said: Readonly<Record<string, unknown>>): TrackerProjects {
  const tracker = Object.entries(makeWorkspaceChange().tracker).filter(([part]) => part !== 'projects');
  const workspace = {
    ...makeWorkspaceChange(),
    tracker: { ...Object.fromEntries(tracker), ...said },
  };
  const why = { comment: '', summary: 'The projects' };
  return workspaceSave(JSON.stringify({ workspace, why }))[0].tracker.projects;
}

/** Whether reading the save says it is malformed. */
function isMalformed(read: () => unknown): boolean {
  try {
    read();
    return false;
  } catch (error: unknown) {
    return error instanceof ZodError;
  }
}

/** What a project is after a save of Acme's window that names these fields, the workspace kept with this tracker. */
function wayAfter(kept: Partial<TrackerSettings>, fields: TrackerSettings['fields']): KeptWay | undefined {
  const settings = makeWorkspaceSettings({ tracker: { ...makeWorkspaceSettings().tracker, ...kept } });
  const change = makeWindowLeft({ tracker: { ...makeWindowLeft().tracker, fields: fields ?? null } });
  return changedWorkspace(makeKeptWorkspace({ settings }), change, {}).settings.tracker.way;
}

test('the projects are taken as chosen, one, several, every one or none, their keys in capitals', () => {
  assert.deepEqual(
    [['ACME'], ['LUM', 'ACME_2', 'Web1'], 'all', []].map((projects) => chosenBy({ projects })),
    [['ACME'], ['LUM', 'ACME_2', 'WEB1'], 'all', []],
  );
});

test('what no key of a project can be is malformed: a digit first, a space, a quote, a sign, an empty one', () => {
  const wrong = ['1ACME', 'AC ME', 'AC"ME', 'AC-ME', 'ACME)', '_ACME', ''];
  assert.deepEqual(
    wrong.map((key) => isMalformed(() => chosenBy({ projects: ['LUM', key] }))),
    wrong.map(() => true),
  );
});

test('at most five hundred projects are chosen by name', () => {
  const keys = Array.from({ length: 501 }, (_one, index) => `P${String(index)}`);
  assert.equal(chosenBy({ projects: keys.slice(1) }).length, 500);
  assert.throws(() => chosenBy({ projects: keys }), { name: 'ZodError' });
});

test('a page open from before the choice sends one project or none, taken as a list of it', () => {
  assert.deepEqual([chosenBy({ project: 'acme' }), chosenBy({ project: '' })], [['ACME'], []]);
});

test('a save that says nothing of the projects, both ways at once, or no key as the one project is malformed', () => {
  const once = /its projects, said once/u;
  assert.throws(() => chosenBy({}), { name: 'ZodError', message: once });
  assert.throws(() => chosenBy({ project: 'ACME', projects: ['ACME'] }), { name: 'ZodError', message: once });
  assert.throws(() => chosenBy({ project: 'AC ME' }), { name: 'ZodError' });
});

test('#437: a save keeps what a project is, whatever projects it chooses', () => {
  const field = { by: 'field', field: 'customfield_1' } as const;
  const carried = { by: 'carried', field: 'customfield_10044' } as const;
  const fields = { project: 'customfield_1', start: 'customfield_2' };
  assert.deepEqual(
    [
      wayAfter({ way: { by: 'own' } }, undefined),
      wayAfter({ way: field, fields }, fields),
      wayAfter({ way: carried }, undefined),
    ],
    [{ by: 'own' }, field, carried],
  );
});

test('a save that names another field for the project tells projects by it, and one that takes it back by none', () => {
  const [kept, next] = [
    { project: 'customfield_1', start: 'customfield_2' },
    { project: 'customfield_7', start: 'customfield_2' },
  ];
  const way = { by: 'field', field: 'customfield_1' } as const;
  assert.deepEqual(
    [wayAfter({ way, fields: kept }, next), wayAfter({ way, fields: kept }, undefined), wayAfter({}, next)],
    [{ by: 'field', field: 'customfield_7' }, undefined, { by: 'field', field: 'customfield_7' }],
  );
});
