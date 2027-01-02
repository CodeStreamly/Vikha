// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the lists the tasks stand in, and of what a project works with, made through one server of a workspace
 * goes by what was saved through another since this one last read the plan.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { BY_ITSELF } from '../../src/application/author.ts';
import { DEMO_ASKER } from '../../src/application/demoSources.ts';
import { givePriorities } from '../../src/application/priorities.ts';
import { changeSaidWork } from '../../src/application/work.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { HeldByMany, keeping, type Save } from '../heldByMany.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeChoice, makePriorityGiven } from '../priorities.ts';
import { makeMoving } from '../work.ts';

/** Whoever makes the changes, by an agent with no words of its own. */
const DANA = {
  ...{ ...BY_ITSELF, lead: '', reader: DEMO_ASKER },
  ...{ by: makeEmail(), comment: '', moving: makeMoving() },
};

/** What a change goes by on a server that read the plan before this was saved through another one. */
async function savedElsewhere(
  save: Save,
): Promise<Parameters<typeof changeSaidWork>[0] & { readonly held: HeldByMany }> {
  const held = new HeldByMany();
  const [plan, other] = [held.server(), held.server()];
  await plan.last();
  await other.rebuiltAfter(() => held.told(save), BY_ITSELF.heldStill);
  return { held, plan, work: held.work, workspace: (await openKeptCopy()).copy };
}

/** What is told of the type «task» that is refused its removal, this saved through another server. */
async function refusedFor(save: Save): Promise<string | undefined> {
  const sources = await savedElsewhere(save);
  const removal = changeSaidWork(sources, { action: 'work.remove', list: 'types', entry: 'task' }, DANA);
  return (await removal.then(() => 'removed', String)).split(': ask the person')[0];
}

test('a type is refused its removal by the tasks another server kept too', async () => {
  assert.deepEqual(
    [await refusedFor(() => undefined), await refusedFor(keeping('ACME-2'))],
    ['RefusedError: The type «task» has tasks (1)', 'RefusedError: The type «task» has tasks (2)'],
  );
});

test('a project given its priorities is called as another server named it', async () => {
  const sources = await savedElsewhere(({ projects }) => {
    projects.known = [makeHarbor({ name: 'Quay' })];
  });
  const moves = [{ from: 'normal', to: 'low', n: sources.held.tasks.kept.size }];
  const asked = makePriorityGiven({ priorities: makeChoice(), moves });
  const told = await givePriorities(sources, { project: 'harbor', asked: () => asked }, DANA);
  const line = 'The project «Quay» works with the priorities «high», «low» now; a new task gets «low»';
  assert.deepEqual([told.name, sources.held.work.lines.map(({ summary }) => summary)], ['Quay', [line]]);
  assert.deepEqual(['team' in told, 'priority' in told], [false, false]);
});
