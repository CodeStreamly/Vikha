// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of a workspace's priorities go with the example it started from: those the example added, but for one that what
 * is left still needs.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES } from '@vikha/domain';
import { test } from 'vitest';
import { withoutExampleRanks } from '../../src/domain/examplePriorities.ts';
import type { KeptWork } from '../../src/domain/keptWork.ts';
import type { OwnTask } from '../../src/domain/ownTasks.ts';
import { makeChoice, makePrioritiesHeld, makeRanked, makeTasksOf } from '../priorities.ts';

/** The priorities left of the usual three and «Critical», which the example added. */
const left = (tasks: readonly OwnTask[] = [], over: Partial<KeptWork> = {}): unknown =>
  withoutExampleRanks(makePrioritiesHeld(tasks, over), ['critical']);

test('#808: the example’s priority goes, and the starting ones stay as they were', () => {
  assert.deepEqual([left(makeTasksOf('high')), left()], [USUAL_PRIORITIES, USUAL_PRIORITIES]);
  assert.deepEqual(withoutExampleRanks(makePrioritiesHeld(), []), makeRanked());
});

test('#808: one that a task has, that a project works with or that a new task gets stays, whoever added it', () => {
  const choices = new Map([['pier', makeChoice({ ids: ['critical'], first: 'critical' })]]);
  assert.deepEqual(
    [left(makeTasksOf('critical')), left([], { choices }), left([], { priority: 'critical' })],
    [makeRanked(), makeRanked(), { ...makeRanked(), priority: 'critical' }],
  );
});
