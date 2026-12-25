// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A tracker shaped its own way: the project and start date read from the fields the workspace names, its status names
 * read through its own table, and the usual shape where the workspace names none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { itemOf, trackerFields } from '../../src/infrastructure/atlassian/issues.ts';
import { shapeOf, USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { taskOf } from '../../src/infrastructure/atlassian/tasks.ts';
import { makeFields } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** A site whose project and start date live in other fields, and whose review step is «Peer check». */
const OWN = {
  fields: { project: 'customfield_20001', start: 'customfield_20002' },
  statuses: { 'Peer check': 'In Review' },
} as const;

test('the project and the start date come from the fields the shape names', () => {
  const raw = {
    key: 'AC-1',
    fields: makeFields({
      customfield_20001: { value: 'Lumen' },
      customfield_20002: '2026-03-02',
      customfield_10015: '2026-01-01',
    }),
  };
  const task = taskOf(raw, OWN);
  assert.deepEqual([task.project, task.item.start], ['Lumen', '2026-03-02']);
});

test('a status is read through the shape, and one it does not name falls to its category', () => {
  const statusOf = (name: string): string =>
    itemOf({ key: 'AC-2', fields: makeFields({ status: { name, statusCategory: { key: 'indeterminate' } } }) }, OWN)
      .status;
  assert.deepEqual([statusOf('Peer check'), statusOf('Ready For QA')], ['In Review', 'In Progress']);
});

test('a change of the start date is found by the field the shape names', () => {
  const item = itemOf(
    {
      key: 'AC-3',
      changelog: {
        histories: [
          {
            created: '2026-03-01T09:00:00.000+0200',
            items: [{ fieldId: 'customfield_20002', to: '2026-03-04', toString: '4 Mar 2026' }],
          },
        ],
      },
    },
    OWN,
  );
  assert.deepEqual(item.history, [{ field: 'start', from: null, to: '2026-03-04', by: null, at: '2026-03-01' }]);
});

test('Jira is asked for its own project of every item, then for the fields of the site’s own', () => {
  assert.deepEqual(trackerFields(Object.values(OWN.fields)).slice(-3), ['project', ...Object.values(OWN.fields)]);
});

test('a workspace that names no fields or statuses reads the usual shape, and one that does reads its own', () => {
  const tracker = makeWorkspaceSettings().tracker;
  assert.deepEqual(
    [shapeOf({ ...tracker, fields: undefined, statuses: undefined }), shapeOf({ ...tracker, ...OWN })],
    [
      { ...USUAL_SHAPE, way: undefined },
      { ...OWN, way: undefined },
    ],
  );
});

test('the usual shape reads «Project» and «Start date» from their usual fields and the review steps as In Review', () => {
  assert.deepEqual(
    [
      USUAL_SHAPE.fields,
      USUAL_SHAPE.statuses['Ready For QA'],
      USUAL_SHAPE.statuses['In Testing'],
      USUAL_SHAPE.statuses['Cancelled'],
    ],
    [{ project: 'customfield_10044', start: 'customfield_10015' }, 'In Review', 'In Review', 'Canceled'],
  );
});

test('a change named only by its field, as older history entries are, is found too', () => {
  const item = itemOf({
    key: 'AC-4',
    changelog: {
      histories: [
        {
          created: '2026-03-01T09:00:00.000+0200',
          items: [{ field: 'duedate', to: '2026-03-09', toString: '9 Mar 2026' }],
        },
      ],
    },
  });
  assert.deepEqual(item.history, [{ field: 'due', from: null, to: '2026-03-09', by: null, at: '2026-03-01' }]);
});
