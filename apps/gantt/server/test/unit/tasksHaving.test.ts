// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks that have an entry, counted by who keeps them: those kept in Vikha, those a tracker keeps, and in neither
 * number a milestone kept in Vikha that its reader sees by its name and dates alone.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { tasksHaving } from '../../src/domain/tasksHaving.ts';
import { makeMilestone } from '../planning.ts';
import { makeKept } from '../priorities.ts';

test('#821 AC1: a milestone kept in Vikha and seen by its name alone is not told as a tracker’s', () => {
  const items = [
    makeMilestone({ key: 'HARB-1', project: 'harbor', kind: 'epic', state: 'progress' }),
    makeMilestone({ key: 'HARB-2', project: 'harbor' }),
    makeMilestone({ key: 'AC-1', project: 'site' }),
  ];
  const asked = { list: 'types', entry: 'epic', project: null, page: 1 } as const;
  const { tasks, tracked, shown } = tasksHaving(makeKept(), { items, own: new Set(['harbor']) }, asked);
  assert.deepEqual([tasks, tracked, shown.map(({ key }) => key)], [1, 1, ['HARB-1']]);
});

test('a task a tracker keeps in no project Vikha knows is counted among the tracker’s', () => {
  const items = [makeMilestone({ key: 'AC-1', project: 'site' }), makeMilestone({ key: 'AC-2', project: null })];
  const asked = { list: 'types', entry: 'epic', project: null, page: 1 } as const;
  const { tasks, tracked } = tasksHaving(makeKept(), { items, own: new Set(['harbor']) }, asked);
  assert.deepEqual([tasks, tracked], [0, 2]);
});
