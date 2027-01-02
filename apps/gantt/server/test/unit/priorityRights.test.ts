// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each right a change of priorities needs, missing alone from one who has every other: the workspace's list, which
 * every task and issue stands in, and a project's choice of them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { refuseGiving } from '../../src/domain/givingPriorities.ts';
import { LackingRightError, PRIORITIES_GIVEN } from '../../src/domain/needs.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { ElsewhereError, refuseUnlessRanked } from '../../src/domain/wholeWorkspace.ts';
import { EVERYTHING, roleWith, type Tick } from '../oneRight.ts';
import { rightsBy, TWO_PROJECTS } from '../rights.ts';

/** The rights of one who may do everything everywhere but these. */
const allBut = (...missing: readonly Tick[]): Rights =>
  rightsBy(roleWith(EVERYTHING.filter((tick) => !missing.includes(tick))), TWO_PROJECTS);

test('#808 AC7: one who sees every project and task but no issue changes no priority of the workspace', () => {
  const blind = allBut('risks.see', 'risks.create', 'risks.change', 'risks.delete');
  assert.doesNotThrow(() => {
    refuseUnlessRanked(allBut());
  });
  assert.throws(() => {
    refuseUnlessRanked(blind);
  }, new ElsewhereError());
});

/** Every act on the plan and on the tasks. */
const OF_TASKS = EVERYTHING.filter((tick) => /^(?:plan|tasks)\./u.test(tick));

test('#808 AC7: one who sees every project and issue but no task changes no priority of the workspace', () => {
  assert.throws(() => {
    refuseUnlessRanked(allBut(...OF_TASKS));
  }, new ElsewhereError());
});

test.each<Tick>(['plan.change', 'tasks.change', 'risks.change'])(
  '#808 AC7: a project is given its priorities by nobody who has every right but %s',
  (missing) => {
    const site = { id: 'site', own: true } as const;
    assert.doesNotThrow(() => {
      refuseGiving(allBut(), site);
    });
    assert.throws(() => {
      refuseGiving(allBut(missing), site);
    }, new LackingRightError(PRIORITIES_GIVEN));
  },
);
