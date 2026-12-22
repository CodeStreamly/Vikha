// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What blocks a task as each person is answered it, on the page and through their AI client: every blocker for one who
 * sees everything, only the tasks they see for anyone else.
 *
 * @remarks
 * In the fixtures' plan the story is blocked by a task the plan does not hold, and blocks the invoice task. In the
 * plan of two projects Dana (`dev-1`, `test/grantPeople.ts`) reads the site's milestone, blocked by one of the site,
 * one of the app and one the plan does not hold.
 */
import assert from 'node:assert/strict';
import type { GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { app, tool } from '../agent.ts';
import { read, toCopy } from '../authorizing.ts';
import { danasPlanClient, fromDana, toldBy } from '../grantPeople.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';

/** The tasks of an answer that say what blocks them, each with its blockers. */
const BLOCKED = z
  .object({
    plan: z.object({ items: z.array(z.object({ key: z.string(), blockedBy: z.array(z.string()).optional() })) }),
  })
  .transform(({ plan }) => plan.items.flatMap(({ key, blockedBy }) => (blockedBy ? [[key, blockedBy]] : [])));

/** The site's task blocked by one of each: a task of the site, one of the app, one the plan does not hold. */
function makeBlockedPlan(): GanttPlan {
  return makeEmptyPlan({
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeMilestone({ blockedBy: ['AC-2', 'AC-9', 'ZZ-1'] }),
      makeMilestone({ key: 'AC-2', blocks: ['AC-1'] }),
      makeMilestone({ key: 'AC-9', project: 'app', blocks: ['AC-1'], blockedBy: ['ZZ-2'] }),
    ],
  });
}

test('AC2, AC3: an agent and the page are answered what blocks each task, one outside the plan by its key', async () => {
  const fetch = await app();
  const page = await fetch(new Request('http://127.0.0.1/api/plan', { headers: { Host: '127.0.0.1' } }));
  const expected = [
    ['AC-3', ['XX-7']],
    ['AC-5', ['AC-3']],
  ];
  assert.deepEqual(
    [BLOCKED.parse(JSON.parse(await tool(fetch, 'read_plan'))), BLOCKED.parse(await page.json())],
    [expected, expected],
  );
});

test('AC2: an agent that asks for one task is told what blocks it, though the blocker is not in the answer', async () => {
  const told: unknown = JSON.parse(await tool(await app(), 'read_plan', { task: 'AC-5' }));
  assert.deepEqual(BLOCKED.parse(told), [['AC-5', ['AC-3']]]);
});

test('AC2: one limited to the site is told only of its blockers, on the page and through their client', async () => {
  const client = await danasPlanClient(makeBlockedPlan(), { access: { projects: ['site'] } });
  const [, opened] = await read(await client.fetch(fromDana(toCopy('/api/plan'))));
  const told: unknown = JSON.parse(await toldBy(client, 'read_plan'));
  const seen = [['AC-1', ['AC-2']]];
  assert.deepEqual([BLOCKED.parse(opened), BLOCKED.parse(told)], [seen, seen]);
});
