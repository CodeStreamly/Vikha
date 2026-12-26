// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The earned value GanttApp draws: the shared domain's figures in the design system's shape, whatever scope it asks of.
 *
 * @remarks
 * The plan is of Thursday 3 Dec 2026. Acme's launch holds one task of 40 hours over the ten working days from 30 Nov,
 * under way with 10 hours logged: 16 hours planned, 8 earned. Lumen has a task of 20 hours, not begun.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttDataShape, GanttItem, GanttProject } from '../../../../design-system/index.d.ts';
import { earnedFigures } from '../../../src/application/earnedFigures.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { plan } from '../../fixtures.ts';

/** The plan told above, its project Acme run as said. */
function makeValuedPlan(deadlines: GanttProject['deadlines'] = 'dated'): GanttDataShape {
  const under = { epic: 'ACME-9', project: 'acme', cat: 'progress', status: 'In Progress', estimate: 40 } as const;
  const work: Record<string, Partial<GanttItem>> = {
    'ACME-1': { ...under, start: '2026-11-30', due: '2026-12-11' },
    'ACME-2': { project: 'lumen', estimate: 20, start: '2026-12-07', due: '2026-12-11' },
    'ACME-9': { type: 'epic', title: 'Launch', project: 'acme', due: '2026-12-11' },
  };
  const items = plan(Object.keys(work)).items.map((item) => ({ ...item, ...work[item.key] }));
  const projects = ['acme', 'lumen'].map((id) => ({ id, name: id, priority: 1, team: [] }));
  const worklogs = [{ person: 'dana', date: '2026-12-01', hours: 10, key: 'ACME-1' }];
  const run = projects.map((project) => (project.id === 'acme' ? { ...project, deadlines } : project));
  return prepare({ ...plan(), today: '2026-12-03', items, projects: run, worklogs });
}

void test('AC1: a milestone’s figures are the shared domain’s, under the names the design system draws them by', () => {
  assert.deepEqual(earnedFigures(makeValuedPlan(), { epic: 'ACME-9' }), {
    ...{ basis: 'hours', apart: null, ongoing: false, bac: 40, pv: 16, ev: 8, ac: 10, sv: -8, cv: -2 },
    ...{ spi: 0.5, cpi: 0.8, eac: 50, etc: 40, vac: -10, pct: 20 },
    milestones: [{ key: 'ACME-9', title: 'Launch', x: 20798, late: false }],
    curve: [
      { monday: 20787, pv: 16, ev: 8, ac: 10, spi: 0.5, cpi: 0.8 },
      { monday: 20794, pv: 40, ev: null, ac: null, spi: null, cpi: null },
      { monday: 20801, pv: 40, ev: null, ac: null, spi: null, cpi: null },
    ],
  });
});

void test('AC1: the company, one project, several, a milestone and a task are each asked as GanttApp asks them', () => {
  const drawn = makeValuedPlan();
  const scopes = [
    ...[{ all: true } as const, { project: 'lumen' }, { project: ['acme', 'lumen'] }],
    ...[{ epic: 'ACME-9' }, { key: 'ACME-2' }, { key: 'ACME-7' }],
  ];
  const budgets = scopes.map((scope) => earnedFigures(drawn, scope)?.bac);
  assert.deepEqual(budgets, [60, 20, 60, 40, 20, undefined]);
});

void test('AC2: a project Settings runs without end has no schedule index, the other projects keep theirs', () => {
  const ongoing = makeValuedPlan('ongoing');
  const told = [{ project: 'acme' }, { project: 'lumen' }].map((scope) => {
    const figures = earnedFigures(ongoing, scope);
    return [figures?.ongoing, figures?.spi, figures?.sv, figures?.cpi];
  });
  assert.deepEqual(told, [
    [true, null, null, 0.8],
    [false, null, 0, null],
  ]);
});

void test('the figures of a scope are worked out once for a plan, and anew for another plan', () => {
  const [drawn, scope] = [makeValuedPlan(), { epic: 'ACME-9' }];
  const first = earnedFigures(drawn, scope);
  const later = earnedFigures({ ...drawn, today: '2026-12-04' }, scope);
  assert.deepEqual([earnedFigures(drawn, { epic: 'ACME-9' }) === first, first?.pv, later?.pv], [true, 16, 20]);
});

void test('a plan whose fields are inherited, as GanttApp hands on one it narrowed, is read as the whole one', () => {
  const drawn = makeValuedPlan();
  const inherited = new Proxy(drawn, { ownKeys: () => [] });
  assert.deepEqual(earnedFigures(inherited, { all: true }), earnedFigures(drawn, { all: true }));
});
