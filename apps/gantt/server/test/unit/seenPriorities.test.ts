// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who is sent the workspace's priorities and what each project chose of them: everybody of the workspace, whatever they
 * may change; a client only the name of the priority on a task they see.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { withPrioritiesSeen } from '../../src/domain/seenPriorities.ts';
import { makeTwoProjectPlan } from '../exporting.ts';
import { makeMilestone } from '../planning.ts';
import { makeRights } from '../rights.ts';
import { makeChoice, makeRanked } from '../priorities.ts';

/** A plan of two projects, each with its choice, and one task of a priority with a name. */
function makeRankedPlan(): GanttPlan {
  const plan = makeTwoProjectPlan({
    items: [
      makeMilestone({
        type: 'task',
        assignee: 'dev-1',
        kind: 'task',
        state: 'todo',
        priority: 'critical',
        priorityName: 'Critical',
      }),
    ],
  });
  const projects = plan.projects.map((project) => ({ ...project, priorities: makeChoice() }));
  return { ...plan, projects, work: { ...USUAL_WORK, ...makeRanked() } };
}

test('#808 AC7: one who may change nothing of them is sent the list and the choice of the projects they see', () => {
  const plan = planSeen(makeRankedPlan(), {
    rights: makeRights({ role: 'member', projects: ['site'] }),
    team: new Set(),
  });
  assert.deepEqual(
    [plan.work, plan.projects.map(({ id, priorities }) => [id, priorities])],
    [{ ...USUAL_WORK, ...makeRanked() }, [['site', makeChoice()]]],
  );
});

test('#808 AC7: a client is sent no list', () => {
  const plan = planSeen(makeRankedPlan(), { rights: makeRights({ role: 'client' }), team: new Set() });
  assert.deepEqual(plan.work, USUAL_WORK);
});

test('#808 AC7: a client is told no project’s choice, only the name of the priority of a task they see', () => {
  const { projects, items } = withPrioritiesSeen(makeRankedPlan(), { isClient: true });
  assert.deepEqual(
    [projects.map((project) => 'priorities' in project), items.map((item) => item.priorityName)],
    [[false, false], ['Critical']],
  );
});

test('a plan with no lists is sent to a client with none', () => {
  assert.equal('work' in withPrioritiesSeen(makeTwoProjectPlan(), { isClient: true }), false);
});
