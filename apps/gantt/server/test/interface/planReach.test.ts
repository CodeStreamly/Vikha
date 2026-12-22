// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as each person is answered it, from the page opened, the page refreshed and their AI client alike: only the
 * people and tasks of the projects they see, and why somebody is away only for one who may edit time off and for the
 * person themselves.
 *
 * @remarks
 * Dana (`dev-1`) signs in and allows the Acme Agent (`test/grantPeople.ts`, access token `secret-2`); Nadia owns the
 * copy. The plan holds the site with Dana's task under a milestone of the app, and the app with Pat's task.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { CALLED } from '../agent.ts';
import { callWith, posted, read, readCall, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeDayAway, makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What of the plan's answer names a person or a task, and what its days away say. */
const NAMING = z.object({
  people: z.array(z.object({ id: z.string() })).transform((all) => all.map(({ id }) => id)),
  timeOff: z
    .array(z.object({ person: z.string(), note: z.string() }))
    .transform((all) => all.map(({ person, note }) => [person, note])),
  items: z
    .array(z.object({ key: z.string(), parent: z.string().nullable(), blocks: z.array(z.string()) }))
    .transform((all) => all.map(({ key, parent, blocks }) => [key, parent, blocks])),
});

/** Dana's task on the site under the app's milestone, blocking it; Pat's milestone; both, and Lee, away. */
function makeTwoProjects(): GanttPlan {
  const [milestone, task] = ['AC-9', 'AC-1'];
  const people = ['dev-1', 'pm-1', 'dev-9'];
  return makeEmptyPlan({
    people: people.map((id) => ({ id, name: `Person ${id}`, short: 'P', norm: 40 })),
    timeOff: people.map((person) => makeDayAway({ person })),
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [id === 'site' ? 'dev-1' : 'pm-1'] })),
    items: [
      makeMilestone({ key: task, type: 'task', assignee: 'dev-1', parent: milestone, blocks: [milestone] }),
      makeMilestone({ key: milestone, project: 'app', assignee: 'pm-1' }),
    ],
    payments: [makePlanPayment({ epic: milestone })],
  });
}

/** Dana's client over the two projects, Dana kept with this role and these rights; a pull brings the same plan. */
async function reading(dana: Partial<WorkspaceMember>): Promise<DanasClient> {
  const { plan } = await services(folder(), new KeptReports());
  const last = () => Promise.resolve({ plan: makeTwoProjects(), notes: [] });
  return danasClient('propose', { dana, swapped: { plan: Object.assign(plan, { last, refresh: last }) } });
}

/** The text a tool answers Dana's client. */
async function toldBy(client: DanasClient, name: string): Promise<string> {
  const [, called] = await readCall(await client.fetch(callWith('secret-2', name, {})));
  return z.object({ result: CALLED }).parse(called).result.content[0]?.text ?? '';
}

/** The plan Dana is answered: opened and refreshed on the page, read and refreshed by her client. */
async function answers(client: DanasClient): Promise<z.infer<typeof NAMING>[]> {
  const [, opened] = await read(await client.fetch(fromDana(toCopy('/api/plan'))));
  const [, refreshed] = await read(await client.fetch(fromDana(posted('/api/refresh', {}))));
  const told: unknown[] = [
    JSON.parse(await toldBy(client, 'read_plan')),
    JSON.parse(await toldBy(client, 'refresh_plan')),
  ];
  return [opened, refreshed, ...told].map((answer) => z.object({ plan: NAMING }).parse(answer).plan);
}

test('one limited to the site reads its people and tasks alone, from the page and from their client', async () => {
  const seen = {
    ...{ people: ['dev-1'], timeOff: [['dev-1', 'Sick']] },
    items: [['AC-1', null, []]],
  };
  assert.deepEqual(await answers(await reading({ access: { projects: ['site'] } })), [seen, seen, seen, seen]);
});

test('one limited to the app reads its people and themselves', async () => {
  const [opened] = await answers(await reading({ access: { projects: ['app'] } }));
  assert.deepEqual(
    [opened?.people, opened?.timeOff],
    [
      ['dev-1', 'pm-1'],
      [
        ['dev-1', 'Sick'],
        ['pm-1', ''],
      ],
    ],
  );
});

test('one who sees every project reads everyone, that they are away, and why only for their own days', async () => {
  const seen = {
    people: ['dev-1', 'pm-1', 'dev-9'],
    timeOff: [
      ['dev-1', 'Sick'],
      ['pm-1', ''],
      ['dev-9', ''],
    ],
    items: [
      ['AC-1', 'AC-9', ['AC-9']],
      ['AC-9', null, []],
    ],
  };
  assert.deepEqual(await answers(await reading({ role: 'member' })), [seen, seen, seen, seen]);
});

test('one who may edit time off reads why everyone is away', async () => {
  const read = await answers(await reading({ access: { areas: { timeOff: 'edit' } } }));
  const why = ['dev-1', 'pm-1', 'dev-9'].map((person) => [person, 'Sick']);
  assert.deepEqual(
    read.map(({ timeOff }) => timeOff),
    [why, why, why, why],
  );
});
