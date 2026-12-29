// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The areas a member's rights may be set in by hand are the ones the design system draws them in.
 *
 * @remarks
 * Run from the vendored bundle's own `GanttAccess` (`test/design.ts`): a new design version with another area fails
 * here until the shared domain follows it. What each role opens is held by `test/unit/rolesOfDesign.test.ts`.
 */
import assert from 'node:assert/strict';
import { AREAS_BY_HAND } from '@vikha/domain';
import { test } from 'vitest';
import { designed } from '../design.ts';

test('the areas are the design system’s', () => {
  assert.deepEqual(designed('return [...NS.GanttAccess.AREAS].sort();', null), [...AREAS_BY_HAND].sort());
});
