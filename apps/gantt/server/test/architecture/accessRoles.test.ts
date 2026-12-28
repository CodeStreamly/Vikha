// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the design system draws of a role is within what the server allows: its areas are the ones `@vikha/domain`
 * decides by, and a role the server knows comes to no more there than its template, so the page never offers what the
 * server refuses.
 *
 * @remarks
 * Run from the vendored bundle's own `GanttRoles` (`test/design.ts`): a new design version that opens an area further
 * fails here until the shared domain follows it.
 */
import assert from 'node:assert/strict';
import { ACCESS_AREAS, ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { designed } from '../design.ts';

/**
 * Each role but the owner's as the design draws it for one on the project: how many areas it opens, and those it opens
 * further than the template given, a level the templates do not know among them.
 */
const DRAWN = `const LEVELS = ['none', 'view', 'edit'];
  return Object.entries(input).filter(([role]) => role !== 'owner').map(([role, template]) => {
    const member = { person: 'dana', role, state: 'active', access: { projects: ['harbor'] } };
    const { areas } = NS.GanttRoles.areas({ projects: [{ id: 'harbor' }], people: [{ id: 'dana' }] }, member).access;
    const allowed = (area) => LEVELS.slice(0, LEVELS.indexOf(template.areas[area]) + 1);
    const opened = Object.keys(areas).filter((area) => areas[area] !== 'none');
    return { role, opens: opened.length > 0, further: Object.keys(areas).filter((area) => !allowed(area).includes(areas[area])) };
  });`;

test('the areas are the design system’s, in its order', () => {
  assert.deepEqual(designed('return NS.GanttAccess.AREAS;', null), ACCESS_AREAS);
});

test('no role the server knows is drawn with an area open further than the server opens it', () => {
  assert.deepEqual(designed(DRAWN, ROLE_TEMPLATES), [
    { role: 'manager', opens: true, further: [] },
    { role: 'member', opens: true, further: [] },
    { role: 'finance', opens: true, further: [] },
    { role: 'client', opens: true, further: [] },
  ]);
});
