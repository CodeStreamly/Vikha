// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace that reads no project of a tracker, over HTTP: its plan holds the project a person made there, and nothing
 * else; a refresh is refused where no tracker is connected, and brings nothing where one is with no project chosen.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { TaskSource } from '../../src/application/ports.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials, NothingChosen } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeAdding, makeAsked } from '../ownProjects.ts';
import { MemoryProjects, namingOver } from '../projects.ts';
import { folder } from '../serving.ts';
import { CLOCK, MemoryPayments } from '../support.ts';

/** The tasks' copy of a workspace that never read one. */
function makeEmptyCache(): JiraCache {
  return new JiraCache(folder());
}

/** Dana, a manager of a workspace with no tracker account unless another source is given, no task ever read and no payment. */
function makeUnconnected(tasks: TaskSource = new NoCredentials(makeEmptyCache())): Promise<DanasClient> {
  const [payments, store] = [new MemoryPayments(), new MemoryProjects()];
  const plan = new PlanService({ ...makePlanSources(payments), tasks, projects: store });
  const projects = namingOver(store, { plans: plan, clock: CLOCK });
  return danasClient('read', { dana: { role: 'manager' }, swapped: { plan, projects } });
}

/** What a refresh pressed by Dana answers: the status and the reason, where one is given. */
async function refreshed(dana: DanasClient): Promise<unknown[]> {
  const [status, answer] = await read(await dana.fetch(fromDana(posted('/api/refresh', {}))));
  return [status, z.object({ reason: z.string().optional() }).parse(answer).reason];
}

/** What the page reads of the plan: the status, the projects by id and name, and how many tasks there are. */
async function shown(dana: DanasClient): Promise<unknown[]> {
  const [status, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const named = z.array(z.object({ id: z.string(), name: z.string(), own: z.boolean().optional() }));
  const plan = z.object({ projects: named, items: z.array(z.unknown()) });
  const { projects, items } = z.object({ plan }).parse(answer).plan;
  return [status, projects, items.length];
}

test('AC1: with no tracker connected the plan is empty, and holds the project made in Vikha once it is', async () => {
  const dana = await makeUnconnected();
  const before = await shown(dana);
  const [status] = await read(
    await dana.fetch(fromDana(posted('/api/projects', { project: makeAsked(), change: makeAdding() }))),
  );
  assert.deepEqual(
    [before, status, await shown(dana)],
    [[200, [], 0], 200, [200, [{ id: 'harbor', name: 'Harbor', own: true }], 0]],
  );
});

test('#729 AC4: to a manager a refresh says none is connected, and none of that once an account with no project chosen is', async () => {
  const [without, chosenNone] = [await makeUnconnected(), await makeUnconnected(new NothingChosen(makeEmptyCache()))];
  assert.deepEqual(
    [await refreshed(without), await refreshed(chosenNone)],
    [
      [409, 'not-connected'],
      [200, undefined],
    ],
  );
});
