// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's mark and a week over the norm: which project the hours stand on decides it, also those logged on a task
 * they are not sent.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { seenMark } from '../../src/domain/seenMark.ts';
import { makeCheckDecision } from '../decisions.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { rightsByEach } from '../rights.ts';
import { makeShown } from '../shown.ts';

/** The work, the people and the costs of every project, so also the hours of a task not sent; no payments. */
function makeNoPayments(): RoleRows {
  return {
    plan: { do: ['see'], whose: 'all' },
    tasks: { do: ['see'], whose: 'all' },
    people: { do: ['see'], whose: 'all' },
    load: { do: ['see'], whose: 'all' },
    costs: { do: ['see'], whose: 'all' },
  };
}

/** Dana's 38 hours on the app and 12 on an invoice task of this project, in the week of 23 Nov 2026. */
function makeWeek(project: string, over: Partial<GanttPlan> = {}): GanttPlan {
  return makeEmptyPlan({
    people: [{ id: 'dev-1', name: 'Dana', short: 'D', norm: 40 }],
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeMilestone({ key: 'AC-3', type: 'task', project: 'app', assignee: 'dev-1' }),
      makeMilestone({ key: 'AC-9', type: 'task', project, invoice: true }),
    ],
    worklogs: [
      { person: 'dev-1', date: '2026-11-24', hours: 38, key: 'AC-3' },
      { person: 'dev-1', date: '2026-11-25', hours: 12, key: 'AC-9' },
    ],
    ...over,
  });
}

/** The mark of one who sees no payments over this plan, its digest left out. */
function markOver(plan: GanttPlan): string {
  const viewer = { rights: rightsByEach([[makeNoPayments(), 'all']], plan), team: new Set(['dev-1']) };
  return seenMark(makeShown({ built: { plan, notes: [] }, today: '2026-11-26' }), viewer, (text) => text);
}

test('a week over the norm that comes with a task moved out of sight moves the mark', () => {
  const checks = [makeCheckDecision({ rule: 'overNorm', project: 'site' })];
  assert.notEqual(markOver(makeWeek('site', { checks })), markOver(makeWeek('app', { checks })));
});

test('such a move that changes no week leaves the mark as it was', () => {
  assert.equal(markOver(makeWeek('site')), markOver(makeWeek('app')));
});

test('the problems found are in the mark only where the check of the norm is off for a project', () => {
  const decided = [
    { rule: 'overNorm', on: false },
    { rule: 'overNorm', on: true },
    { rule: 'overdue', on: false },
  ].map((over) => makeCheckDecision({ ...over, project: 'site' }));
  const [off, , other] = decided;
  assert.ok(off !== undefined && other !== undefined);
  const told = [...decided.map((check) => [check]), [other, off]].map((checks) => {
    const mark = markOver(makeWeek('app', { checks }));
    return ['"found":["overNorm:dev-1:20780"]', '"found":[]'].map((found) => mark.includes(found));
  });
  const [found, none] = [
    [true, false],
    [false, true],
  ];
  assert.deepEqual(told, [found, none, none, found]);
});
