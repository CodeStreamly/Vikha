// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the lists the tasks stand in, and of what a project works with, is made over the plan as it is when the
 * change is written: the tasks it counts, the project it is of and what that project is called.
 *
 * @remarks
 * Something is saved right as the change comes to the plan's line. Dana may do everything in the workspace, or on two
 * projects of it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { BY_ITSELF } from '../../src/application/author.ts';
import type { PlanService } from '../../src/application/refresh.ts';
import type { Services } from '../../src/interface/services.ts';
import type { Prepared } from '../changingWorks.ts';
import { MemoryWork } from '../memoryWork.ts';
import {
  danaWith,
  danaWithin,
  EVERYTHING,
  pageAnswer,
  toolAnswer,
  type Answered,
  type DanaServed,
  type Work,
} from '../oneRight.ts';
import { makeAdding, makeAsked, makeMaker } from '../ownProjects.ts';
import { makeTaskChanging } from '../ownTasks.ts';
import { makeProjectChange } from '../projects.ts';
import { givenWork } from '../rankingWorks.ts';
import { taskAskerBy } from '../savers.ts';

/** What is saved in the workspace meanwhile. */
type Saved = (kept: Services) => Promise<unknown>;

/** Asks for the work at a door. */
type Door = (dana: DanaServed) => Promise<Answered>;

/** What is answered to this asked of Dana, the other save made right as its own comes to the plan's line, and the lines after it. */
async function asSaved(
  ask: Door,
  saved: Saved,
  asker?: DanaServed,
): Promise<readonly [Answered, readonly (string | null)[]]> {
  const dana = asker ?? (await danaWith(EVERYTHING));
  const { plan, work } = dana.kept;
  assert.ok(work instanceof MemoryWork);
  const rebuiltAfter = plan.rebuiltAfter.bind(plan);
  const first: PlanService['rebuiltAfter'] = async (...asked) => {
    Object.assign(plan, { rebuiltAfter });
    await saved(dana.kept);
    return rebuiltAfter(...asked);
  };
  Object.assign(plan, { rebuiltAfter: first });
  return [await ask(dana), work.lines.map(({ summary }) => summary)];
}

/** «Checkout» is moved to review. */
const reviewed: Saved = ({ tasks }) =>
  tasks.change(taskAskerBy('dev-1'), 'HARB-2', makeTaskChanging({ state: 'todo' }, { state: 'review' }));

/** «Harbor» is called «Quay» from then on. */
const renamed: Saved = ({ projects }) =>
  projects.change({ ...BY_ITSELF, id: 'harbor', seen: 1 }, { name: 'Quay' }, makeProjectChange());

/** «Pier» is made. */
const pierMade: Saved = ({ projects }) => projects.add(makeMaker(), makeAsked({ name: 'Pier' }), makeAdding());

/** The line of a project called so given its priorities, and the same with whose agent did it. */
const makeGivenLines = (name: string): readonly [page: string, agent: string] => {
  const line = `The project «${name}» works with the priorities «high», «low» now; a new task gets «low»`;
  return [line, `Agent on behalf of Dana: ${line}`];
};

/** The doors a project is given its priorities at. */
const doorsOf = ({ page, tool }: Prepared): readonly Door[] => [
  (dana) => pageAnswer(dana, page),
  (dana) => toolAnswer(dana, { tool }),
];

test('AC2: a status removed with nowhere for its tasks is refused by how many stand in it when it is written', async () => {
  const removal: Work['tool'] = ['remove_status', { status: 'review' }];
  const refused = async (saved: Saved): Promise<readonly [told: string | undefined, lines: number]> => {
    const [answer, lines] = await asSaved((dana) => toolAnswer(dana, { tool: removal }), saved);
    return [String(answer).split(': ask the person')[0], lines.length];
  };
  assert.deepEqual(
    [await refused(() => Promise.resolve()), await refused(reviewed)],
    [
      ['The status «In Review» has tasks (1)', 0],
      ['The status «In Review» has tasks (2)', 0],
    ],
  );
});

test('a project given its priorities is called in their line as it is when they are written', async () => {
  const given = await Promise.all(doorsOf(givenWork()).map(async (door) => asSaved(door, renamed)));
  assert.deepEqual(
    given,
    makeGivenLines('Quay').map((line) => ['done', [line]]),
  );
});

test('a project made right before its priorities are written is given them by one whose it is by then', async () => {
  const tool: Work['tool'] = ['choose_priorities', { project: 'pier', priorities: ['high', 'low'], first: 'low' }];
  const dana = await danaWithin('harbor');
  await dana.setDana({ access: { projects: ['harbor', 'pier'] } });
  const given = await asSaved((asker) => toolAnswer(asker, { tool }), pierMade, dana);
  assert.deepEqual(given, ['done', makeGivenLines('Pier').slice(1)]);
});
