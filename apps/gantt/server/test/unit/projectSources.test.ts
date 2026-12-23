// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which project a source met for the first time joins, and which one a task with no source is of: the one the tracker
 * itself called so, whatever it is called in Vikha.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { projectOf, recognized, type KnownProject } from '../../src/domain/projects.ts';
import { makeKnown, makeProjectStep, makeSeen } from '../projects.ts';
import { sourcedTasks } from '../support.ts';

/** The website under an id that no name of it gave, called «Lumen Works» in Vikha alone. */
function makeRenamed(over: Partial<KnownProject> = {}): KnownProject {
  const formerNames = [{ name: 'Acme — Website', until: '2026-12-01' }];
  return makeKnown({ id: 'site', name: 'Lumen Works', formerNames, ...over });
}

/** A project of Lumen Works alone, met with these sources. */
function makeMet(sources: KnownProject['sources'] = []): KnownProject {
  return makeKnown({ id: 'lumenworks', name: 'Lumen Works', sources });
}

/** The ids of the projects known once a source of this name was met beside this one. */
function idsAfter(known: KnownProject, name: string): string[] {
  return recognized([known], [makeSeen({ id: 't-9', name })], '2026-12-03').map(({ id }) => id);
}

test('a source met for the first time joins the project one of whose own sources is called so', () => {
  const [website, app] = [
    { id: 't-1', name: 'Acme — Website' },
    { id: 't-2', name: 'App' },
  ];
  const met = { id: 't-9', name: 'App' };
  assert.deepEqual(
    recognized([makeRenamed({ sources: [website, app] })], [makeSeen({ id: 't-9', name: 'App' })], '2026-12-03'),
    [makeRenamed({ sources: [website, app, met] })],
  );
});

test('a source called as a project with a source was renamed to in Vikha is a project of its own', () => {
  const [seen, source] = [makeSeen({ id: 't-9', name: 'Lumen Works' }), { id: 't-9', name: 'Lumen Works' }];
  assert.deepEqual(recognized([makeRenamed()], [seen], '2026-12-03'), [makeRenamed(), makeMet([source])]);
});

test('a source joins the project of no source by the name it had before anyone changed it in Vikha', () => {
  const log = ['Acme — Website', 'Acme Portal'].map((name) =>
    makeProjectStep({ before: { name, code: null, formerNames: [] } }),
  );
  const renamed = makeRenamed({ sources: [], log });
  assert.deepEqual(
    ['Acme — Website', 'Acme Portal', 'Lumen Works'].map((name) => idsAfter(renamed, name)),
    [['site'], ['site', 'acmeportal'], ['site', 'lumenworks']],
  );
});

test('a source joins the project of no source that nobody changed by its name', () => {
  assert.deepEqual(idsAfter(makeKnown({ id: 'site', sources: [] }), 'Acme — Website'), ['site']);
});

test('a source called as no project was joins the one of no source that got its id from the name', () => {
  assert.deepEqual(idsAfter(makeKnown({ name: 'Acme Website \u00e9', sources: [] }), 'Acme — Website'), [
    'acmewebsite',
  ]);
});

test('a task with no source is of the project whose source is called so, and of its name alone when none is', () => {
  const of = projectOf([makeRenamed()]);
  const [plain] = sourcedTasks();
  assert.ok(plain !== undefined);
  assert.deepEqual([of(plain), of({ ...plain, project: 'Lumen Works' })], [makeRenamed(), makeMet()]);
});
