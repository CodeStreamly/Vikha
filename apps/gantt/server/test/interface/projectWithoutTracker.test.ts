// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace that connects no tracker, over HTTP: its plan holds the project a person made there, and nothing else.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { ProjectsService } from '../../src/application/projectChanges.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { JiraCache, NoCredentials } from '../../src/infrastructure/atlassian/cache.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeAdding, makeAsked } from '../ownProjects.ts';
import { MemoryProjects } from '../projects.ts';
import { folder } from '../serving.ts';
import { CLOCK, MemoryPayments } from '../support.ts';

/** Dana, a manager of a workspace with no tracker account, no task ever read and no payment. */
function makeUnconnected(): Promise<DanasClient> {
  const [payments, store] = [new MemoryPayments(), new MemoryProjects()];
  const tasks = new NoCredentials(new JiraCache(folder()));
  const plan = new PlanService({ ...makePlanSources(payments), tasks, projects: store });
  const projects = new ProjectsService({ store, plans: plan, clock: CLOCK });
  return danasClient('read', { dana: { role: 'manager' }, swapped: { plan, projects } });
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
