// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's role templates are the design system's: the areas and roles `GanttAccess` draws «Team and access» with
 * are the ones `@vikha/domain` decides by, so the page never shows a right the server refuses or hides one it grants.
 *
 * @remarks
 * The templates are read from the vendored bundle's own `GanttAccess` source and run in an empty context: a new design
 * version that changes a template fails here until the shared domain follows it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { ACCESS_AREAS, ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { REPOSITORY } from '../support.ts';

/** The design system's bundle, as vendored. */
const BUNDLE = readFileSync(new URL('apps/gantt/design-system/bundle.js', REPOSITORY), 'utf8');

/** The areas and role templates of the bundle's `GanttAccess`, from its opening up to what copies a template. */
function designTemplates(): unknown {
  const start = BUNDLE.indexOf('const GanttAccess = (function () {');
  const end = BUNDLE.indexOf('function template(role)', start);
  const source = BUNDLE.slice(start + 'const GanttAccess = '.length, end);
  const text: unknown = runInNewContext(`${source} return JSON.stringify({ AREAS, ROLES }); })()`);
  return JSON.parse(String(text));
}

test('the areas and every role template are the design system’s, in its order', () => {
  assert.deepEqual(designTemplates(), JSON.parse(JSON.stringify({ AREAS: ACCESS_AREAS, ROLES: ROLE_TEMPLATES })));
});
