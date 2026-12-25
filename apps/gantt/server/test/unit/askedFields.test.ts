// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The fields a pull asks a site for besides the standard ones (#410): those that may tell a project, in one order
 * whatever told them, and the start, each only where the site has it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { trackerFields } from '../../src/infrastructure/atlassian/issues.ts';
import { askedOn, projectKeyOf } from '../../src/infrastructure/atlassian/reading.ts';
import { USUAL_SHAPE, type TrackerShape } from '../../src/infrastructure/atlassian/shape.ts';
import type { SiteProjects } from '../../src/infrastructure/atlassian/tasks.ts';
import { makeProjectField } from '../jiraSite.ts';

/** What is asked beside the standard fields, what may tell a project, and what tells one not told yet. */
async function askedFor(
  way: TrackerShape['way'],
  listed: readonly unknown[] = [],
  before: SiteProjects | null = null,
): Promise<unknown[]> {
  const read = (): Promise<string> => Promise.resolve(JSON.stringify(listed));
  const { fields, telling, field } = await askedOn(read, { ...USUAL_SHAPE, way }, before);
  return [fields.slice(trackerFields([]).length), telling, field];
}

test('a workspace connected before several projects is asked for its field and its start, whatever the site lists', async () => {
  assert.deepEqual(await askedFor({ by: 'carried', field: 'customfield_10044' }), [
    ['customfield_10044', 'customfield_10015'],
    ['customfield_10044'],
    'customfield_10044',
  ]);
});

test('where each project is told by itself no field is asked to tell one, and the start only where it is listed', async () => {
  const start = { id: 'customfield_10015', name: 'Start date' };
  assert.deepEqual(
    [await askedFor({ by: 'own' }, [makeProjectField(), start]), await askedFor({ by: 'own' })],
    [
      [['customfield_10015'], [], null],
      [[], [], null],
    ],
  );
});

test('the fields that told projects before are asked in one order, and the one named now tells a new one', async () => {
  const ways = { 10001: { by: 'field', field: 'customfield_1' }, 10002: { by: 'own' } } as const;
  const before = { site: 'https://acme.example', names: {}, ways };
  assert.deepEqual(await askedFor({ by: 'carried', field: 'customfield_2' }, [], before), [
    ['customfield_1', 'customfield_2', 'customfield_10015'],
    ['customfield_1', 'customfield_2'],
    'customfield_2',
  ]);
});

test('the project of a task is what its key begins with, however long its number', () => {
  assert.deepEqual(['ACME-1', 'ACME_2-1205', 'W3B-40'].map(projectKeyOf), ['ACME', 'ACME_2', 'W3B']);
});
