// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan's tools over MCP with filters: each answers with what is asked for and says what it applied, left out and
 * does not know; without one it answers as the page reads; the refresh answers with the plan, or in short when asked.
 *
 * @remarks
 * The fixtures' plan holds five tasks of `acmewebsite`, three payments of it, one received on 2 Dec 2026, and one
 * payment the chart could not place. The copy's clock reads 4 Dec 2026.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { financeSeen } from '../../src/domain/planningRates.ts';
import type { Built } from '../../src/domain/seen.ts';
import { app, CALLED, result, tool, type Fetch } from '../agent.ts';
import { callWith, readCall } from '../authorizing.ts';
import { makeAgentCost } from '../factories.ts';
import { danasClient } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What a filter says it did. */
const FILTER = z.object({ applied: z.unknown(), leftOut: z.unknown(), unknown: z.array(z.string()) });

/** The plan's tasks and what the filter did. */
const READ = z.object({ plan: z.object({ items: z.array(z.object({ key: z.string() })) }), filter: FILTER });

/** What the page is answered of the plan. */
const PAGE = z.object({ plan: z.unknown(), notes: z.unknown(), problems: z.array(z.looseObject({ id: z.string() })) });

/** The problems of the fixtures' plan on 4 Dec 2026. */
const FIXTURE_PROBLEMS = ['blockedLong:AC-3', 'lowEvm:AC-2:lowSpi', 'noRate:PL-2:2026-11-01'];

/** The tasks' keys and what the filter did, from the text `read_plan` answers. */
function readOf(text: string): [string[], z.infer<typeof FILTER>] {
  const { plan, filter } = READ.parse(JSON.parse(text));
  return [plan.items.map(({ key }) => key), filter];
}

/** The tasks' keys this ask answers the copy's owner with. */
async function keysRead(fetch: Fetch, ask: object): Promise<string[]> {
  return readOf(await tool(fetch, 'read_plan', ask))[0];
}

test('AC1: without a filter an agent reads the very plan, problems and notes the page reads', async () => {
  const fetch = await app();
  const page = await fetch(new Request('http://127.0.0.1/api/plan', { headers: { Host: '127.0.0.1' } }));
  const { plan, notes, problems } = PAGE.parse(await page.json());
  assert.deepEqual(JSON.parse(await tool(fetch, 'read_plan')), { plan, notes, problems });
  assert.deepEqual(
    problems.map(({ id }) => id),
    FIXTURE_PROBLEMS,
  );
});

test('each filter of the plan reaches it: person, task, status, period, due day', async () => {
  const fetch = await app();
  assert.deepEqual(
    [
      await keysRead(fetch, { people: ['pm-1'], projects: ['Acme — Website'] }),
      await keysRead(fetch, { task: 'AC-3' }),
      await keysRead(fetch, { statuses: ['Blocked'] }),
      await keysRead(fetch, { from: '2026-12-05', to: '2026-12-31' }),
      await keysRead(fetch, { dueBefore: '2026-12-05' }),
      await keysRead(fetch, { overdue: true }),
    ],
    [['AC-1', 'AC-5'], ['AC-3'], ['AC-3'], ['AC-2', 'AC-5'], ['AC-3'], []],
  );
});

test('what is not known answers an empty plan and the reason, and is no error', async () => {
  const called = CALLED.extend({ isError: z.boolean().optional() }).parse(
    await result(await app(), 'tools/call', { name: 'read_plan', arguments: { projects: ['Lumen'] } }),
  );
  const [keys, filter] = readOf(called.content[0]?.text ?? '');
  assert.deepEqual(
    [called.isError, keys, filter.applied, filter.unknown],
    [undefined, [], { projects: [] }, ['No project «Lumen» among those that may be seen']],
  );
});

test("my tasks are Dana's for the client she allowed, and a project she may not see is not known to it", async () => {
  const [client, elsewhere] = [
    await danasClient('read'),
    await danasClient('read', { dana: { access: { projects: ['elsewhere'] } } }),
  ];
  const asked = async (of: typeof client, ask: Record<string, unknown>) => {
    const [, answer] = await readCall(await of.fetch(callWith('secret-2', 'read_plan', ask)));
    return readOf(z.object({ result: CALLED }).parse(answer).result.content[0]?.text ?? '');
  };
  assert.deepEqual(
    [await asked(client, { mine: true }), await asked(elsewhere, { projects: ['acmewebsite'] })],
    [
      [['AC-2', 'AC-3', 'AC-4'], { applied: { people: ['dev-1'] }, leftOut: { items: 1, problems: 0 }, unknown: [] }],
      [
        [],
        {
          ...{ applied: { projects: [] }, leftOut: { items: 0, problems: 0 } },
          unknown: ['No project «acmewebsite» among those that may be seen'],
        },
      ],
    ],
  );
});

test('the payments of a project, and those of a period, come with how many were left out', async () => {
  const fetch = await app();
  const ids = z.array(z.object({ id: z.string() })).transform((all) => all.map(({ id }) => id));
  const read = async (ask: object) =>
    z
      .object({ payments: ids, unplaced: ids, filter: FILTER.pick({ leftOut: true }) })
      .parse(JSON.parse(await tool(fetch, 'read_payments', ask)));
  assert.deepEqual(
    [await read({ projects: ['acmewebsite'] }), await read({ from: '2026-12-02', to: '2026-12-02' })],
    [
      { payments: ['PL-1', 'PL-2', 'PL-5'], unplaced: [], filter: { leftOut: { payments: 0, unplaced: 1 } } },
      { payments: ['PL-1'], unplaced: [], filter: { leftOut: { payments: 2, unplaced: 1 } } },
    ],
  );
});

test('the procurements come by their period and project, with how many were left out', async () => {
  const fetch = await app();
  await tool(fetch, 'record_cost', makeAgentCost({ project: 'acme website' }));
  const read = async (ask: object) => {
    const { costs, filter } = z
      .object({ costs: z.array(z.object({ title: z.string() })), filter: FILTER })
      .parse(JSON.parse(await tool(fetch, 'read_costs', ask)));
    return [costs.map(({ title }) => title), filter.applied, filter.leftOut];
  };
  assert.deepEqual(
    [await read({ projects: ['acmewebsite'], from: '2027-01-01' }), await read({ people: ['pm-1'] })],
    [
      [['Design seats'], { projects: ['acmewebsite'], from: '2027-01-01' }, { costs: 0 }],
      [[], { people: ['pm-1'] }, { costs: 1 }],
    ],
  );
});

/** The value as it arrives in JSON. */
function asSent(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

/** The whole plan as its reader is sent it: a rate offered only for a currency that has none. */
function asRead({ plan, notes }: Built): unknown {
  return asSent({ plan: { ...plan, finance: plan.finance && financeSeen(plan.finance, plan) }, notes });
}

/** What `refresh_plan` answers when it is sent this, over a tracker that brings the same tasks again; and the plan. */
async function refreshedWith(sent: Record<string, unknown>) {
  const { plan } = await services(folder(), new KeptReports());
  const pulled = Object.assign(plan, { refresh: () => plan.last() });
  const answer: unknown = JSON.parse(await tool(await app(undefined, { plan: pulled }), 'refresh_plan', sent));
  return { answer, built: await plan.last() };
}

/** What the fixtures' plan is answered with beside its notes: its problems, by their ids. */
const PROBLEMS_READ = z.object({ problems: z.array(z.object({ id: z.string() })) });

test('a refresh that names no answer gives the plan and its problems, as one asked for the plan', async () => {
  const [unnamed, named] = [await refreshedWith({}), await refreshedWith({ answer: 'plan' })];
  const { problems, ...answer } = z.looseObject({ problems: z.unknown() }).parse(unnamed.answer);
  assert.deepEqual([answer, named.answer], [asRead(unnamed.built), unnamed.answer]);
  assert.deepEqual(
    PROBLEMS_READ.parse({ problems }).problems.map(({ id }) => id),
    FIXTURE_PROBLEMS,
  );
});

test('a refresh asked for the summary says when the tasks were read, how many, what changed, and the problems', async () => {
  const { answer, built } = await refreshedWith({ answer: 'summary' });
  assert.deepEqual(answer, {
    readAt: '2026-12-03T19:40',
    items: 5,
    sinceLastRead: { added: 0, changed: 0, removed: 0 },
    notes: built.notes,
    problemCount: 3,
  });
});
