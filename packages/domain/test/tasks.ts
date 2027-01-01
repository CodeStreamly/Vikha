// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The form of a task kept in Vikha, for the tests of every package: a task of the site, called, placed and of a type and
 * a status, of the priority nobody chose, with nothing else said.
 *
 * @remarks
 * Reached through `@vikha/domain/testing`; the defaults are pinned by `test/taskRules.test.ts`.
 */
import type { TaskDraft } from '../src/task.ts';
import type { WorkKnown } from '../src/taskDays.ts';
import { EMPTY_TASK, type hoursLeft } from '../src/taskRules.ts';

/** «Checkout» of the site, of the starting type of a task, not started. */
export function makeDraft(over: Partial<TaskDraft> = {}): TaskDraft {
  const said = { title: 'Checkout', project: 'site', kind: 'task', state: 'todo', priority: 'normal' } as const;
  return { ...EMPTY_TASK, ...said, ...over };
}

/** Eight hours estimated on work in progress, with nothing said of what is left, none spent and no day it was fixed. */
export function makeEstimated(over: Partial<Parameters<typeof hoursLeft>[0]> = {}): Parameters<typeof hoursLeft>[0] {
  return { estimate: 8, remaining: null, spent: null, means: 'progress', estimateAt: null, ...over };
}

/** What is known of a task made to be done on the first of December: it never moved, and no hours are logged on it. */
export function makeWorkKnown(over: Partial<WorkKnown> = {}): WorkKnown {
  return { made: '2026-12-01', madeAs: 'todo', moves: [], firstHours: null, ...over };
}

/** Everything a form can say, whatever the level: for what each level keeps of it. */
export function makeFullDraft(over: Partial<TaskDraft> = {}): TaskDraft {
  return makeDraft({
    ...{
      parent: 'AC-2',
      blockedNote: 'The bank',
      assignee: 'dana',
      owner: 'lee',
      start: '2026-12-07',
      due: '2026-12-11',
    },
    ...{ priority: 'high', labels: ['Launch'] },
    ...{ notBefore: '2026-12-01', notAfter: '2026-12-31', estimate: 8, remaining: 3, blocks: ['AC-3'], ai: true },
    ...{ description: 'Cards', criteria: ['It pays'], repo: 'acme/shop', components: ['checkout'], agents: false },
    ...over,
  });
}
