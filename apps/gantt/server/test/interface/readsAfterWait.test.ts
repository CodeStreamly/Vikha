// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A right asked again once a wait is over costs one short question of the workspace at most: whether it is as held.
 *
 * @remarks
 * No workspace is read whole for it, and those of the whole copy are not gone over. A step that takes longer than what
 * is held may be gone by stands in line right behind the save (`test/waitingSaves.ts`), so the rights its answer is
 * narrowed to are asked again.
 */
import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { StoppedMoment } from '../access.ts';
import { plannedWorks } from '../changingWorks.ts';
import { MemoryBelonging, MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { answeredBehind, askedByAgent, askedOnPage, type Asking, type Outcome } from '../waitingSaves.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

/** How often, since the wait, the workspace was asked whether it is as held, read whole, and those of the copy gone over. */
type Reads = readonly [asHeld: number, whole: number, overAll: number];

/** What came of what is asked, answered six seconds after its save, and what was read of workspaces for that. */
async function readsBehind(asking: Asking): Promise<readonly [Outcome, Reads]> {
  const clock = vi.spyOn(StoppedMoment.prototype, 'seconds');
  const keeping = vi.spyOn(MemoryWorkspaces.prototype, 'keepingOf');
  const whole = (['first', 'byId', 'asKept'] as const).map((name) => vi.spyOn(MemoryWorkspaces.prototype, name));
  const overAll = vi.spyOn(MemoryBelonging.prototype, 'allOf');
  const outcome = await answeredBehind(asking, () => {
    vi.clearAllMocks();
    clock.mockReturnValue(new StoppedMoment().at + 6);
  });
  const read = whole.reduce((sum, one) => sum + one.mock.calls.length, 0);
  return [outcome, [keeping.mock.calls.length, read, overAll.mock.calls.length]];
}

/** The changes answered with the task as its person sees it once the plan has come. */
const TASKS = plannedWorks().filter(([name]) => name.startsWith('a task'));

/** Kept and answered. */
const DONE: Outcome = ['done', true];

test.each(TASKS)(
  '%s, its answer waited for, asks of the workspace only whether it is as held, and for an agent nothing',
  async (_name, work) => {
    assert.deepEqual(
      [await readsBehind(askedOnPage(work)), await readsBehind(askedByAgent(work))],
      [
        [DONE, [1, 0, 0]],
        [DONE, [0, 0, 0]],
      ],
    );
  },
);
