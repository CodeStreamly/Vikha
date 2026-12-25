// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What blocks a task is the same in the plan's `blockedBy`, which an agent reads, and in the page's task window.
 *
 * @remarks
 * The window lists the blockers the design system's own index finds (`GanttIndex.blockersOf`), run here from the
 * vendored bundle's source on the demo studio's plan. The index knows only the plan's items, so a blocker outside the
 * plan is in `blockedBy` alone.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'vitest';
import { buildPlan } from '../../src/domain/plan.ts';
import { workOn } from '../../src/infrastructure/demo/work.ts';
import { REPOSITORY, sources } from '../support.ts';

/** The design system's bundle, as vendored. */
const BUNDLE = readFileSync(new URL('apps/gantt/design-system/bundle.js', REPOSITORY), 'utf8');

/** The source of the bundle's index of a plan. */
function indexSource(): string {
  const [start, end] = ['const GanttIndex = (function', 'NS.GanttIndex = GanttIndex;'];
  const from = BUNDLE.indexOf(start);
  return BUNDLE.slice(from, BUNDLE.indexOf(end, from) + end.length);
}

test('AC2: the task window lists the very blockers the plan names, and the demo has some', () => {
  const plan = buildPlan(sources({ tasks: workOn('2026-12-18'), today: '2026-12-18' }));
  const script = `const NS = {}; ${indexSource()} const plan = JSON.parse(given);
    JSON.stringify(plan.items.map((i) => [i.key, NS.GanttIndex.of(plan).blockersOf(i.key).map((b) => b.key)]))`;
  const listed: unknown = JSON.parse(String(runInNewContext(script, { given: JSON.stringify(plan) })));
  const held = new Set(plan.items.map(({ key }) => key));
  const outside = plan.items.flatMap(({ blockedBy = [] }) => blockedBy.filter((blocker) => !held.has(blocker)));
  assert.deepEqual(
    plan.items.map(({ key, blockedBy = [] }) => [key, blockedBy.filter((blocker) => held.has(blocker))]),
    listed,
  );
  assert.deepEqual(outside, ['LEGAL-14']);
  assert.deepEqual(plan.items.find(({ key }) => key === 'DEMO-106')?.blockedBy, ['DEMO-101']);
});
