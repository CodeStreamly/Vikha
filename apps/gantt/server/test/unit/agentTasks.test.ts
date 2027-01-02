// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What an agent reads of a task kept in Vikha that a tracker's does not have, and a refresh that brought it as it was. */
import assert from 'node:assert/strict';
import type { GanttItem } from '@vikha/domain';
import { test } from 'vitest';
import { readPlan, refreshSummary } from '../../src/application/planReading.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeSeedTeam } from '../copying.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { askerWith } from '../savers.ts';

/** The owner of the copy. */
const OWNER = askerWith(OWNERS_RIGHTS);

/** The sources of a plan of these tasks, the same however often it is read. */
function sourcesOf(items: GanttItem[]): Parameters<typeof refreshSummary>[0] {
  const built = () => Promise.resolve({ plan: makeEmptyPlan({ items }), notes: [] });
  return {
    plans: { last: built, refresh: built },
    copy: { held: () => null, team: async () => teamFrom(makeSeedTeam()) },
    clock: { today: () => '2026-12-04' },
    settings: { read: () => Promise.resolve(null) },
  };
}

/** A tracker's milestone and a task kept in Vikha, both with labels and words. */
const makeBoth = (): GanttItem[] => [
  makeMilestone({ labels: ['Theirs'], description: 'Plans' }),
  makeMilestone({
    key: 'ACME-1',
    type: 'task',
    kind: 'task',
    priority: 'high',
    labels: ['Launch'],
    description: 'Pay',
  }),
];

test('#492 AC5: a task kept in Vikha is read with its priority and its labels, a tracker’s with the tracker’s labels', async () => {
  const { plan } = await readPlan(sourcesOf(makeBoth()), {}, OWNER);
  assert.deepEqual(
    plan.items.map((item) => [item.key, item.priority, item.labels]),
    [
      ['AC-1', undefined, ['Theirs']],
      ['ACME-1', 'high', ['Launch']],
    ],
  );
});

test('a refresh that brings the same tasks says none changed, whatever of them an agent is not told', async () => {
  const { sinceLastRead } = await refreshSummary(sourcesOf(makeBoth()), () => Promise.resolve(OWNER));
  assert.deepEqual(sinceLastRead, { added: 0, changed: 0, removed: 0 });
});
