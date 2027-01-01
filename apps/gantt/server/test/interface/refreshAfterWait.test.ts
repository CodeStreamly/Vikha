// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A refresh answers by the rights whoever asked has once the pull has ended: one who left meanwhile is told so and not
 * the plan, on the page and by their AI client, and one limited to a project meanwhile is given that project alone.
 *
 * @remarks
 * Dana manages Nadia's workspace, its plan holds the site and the app, and her place changes before each pull ends.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { Built } from '../../src/domain/seen.ts';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { KEY } from '../agent.ts';
import { makeKeySet, MemoryAgentKeys } from '../agentKeys.ts';
import { askedAt, callWith, posted, read, readCall } from '../authorizing.ts';
import { danasClient, fromDana, toldBy, type DanasClient } from '../grantPeople.ts';
import { HOME } from '../hostBrowser.ts';
import { endIn, IN_ACME, IN_QUILLBROOK, lettingIn } from '../lettingIn.ts';
import { makeEmptyPlan } from '../planning.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** The site and the app. */
const PROJECTS = [
  { id: 'site', name: 'Site', priority: 1, team: [] },
  { id: 'app', name: 'App', priority: 1, team: [] },
];

/** What an agent is told once its token has run out or its key was replaced. */
const WORN = 'This token or key works no longer: renew the token, or take the key the workspace has now';

/** What a plan answered holds, as far as these tests read it. */
const PLAN = z.object({ plan: z.object({ projects: z.array(z.object({ id: z.string() })) }) });

/** The ids of the projects an answer's plan holds. */
function projectsIn(answer: unknown): string[] {
  return PLAN.parse(answer).plan.projects.map(({ id }) => id);
}

/**
 * Dana's client, a manager's, over a plan each pull of which ends once this is done, and what was reported; the
 * workspace's agent key is among these.
 */
async function whilePulling(
  meanwhile: (client: DanasClient) => Promise<void>,
  agentKeys = new MemoryAgentKeys(keyDigest(KEY)),
): Promise<[DanasClient, KeptReports]> {
  const [reports, built] = [new KeptReports(), { plan: makeEmptyPlan({ projects: PROJECTS }), notes: [] }];
  const { plan: plans } = await services(folder(), reports);
  const [last, ground] = [() => Promise.resolve(built), () => Promise.resolve(built.plan)];
  const refresh = async (): Promise<Built> => {
    await meanwhile(client);
    return built;
  };
  const plan = Object.assign(plans, { last, ground, refresh });
  const client = await danasClient('propose', {
    dana: { role: 'manager' },
    swapped: { plan, reporter: reports, agentKeys },
  });
  return [client, reports];
}

/** The answer to the page's refresh by Dana. */
async function refreshed(client: DanasClient): Promise<[number, unknown]> {
  return read(await client.fetch(fromDana(posted('/api/refresh', {}))));
}

test('one who left while the plan was pulled is told so, and nothing of the plan', async () => {
  const [client, { reports }] = await whilePulling(({ setDana }) => setDana({ state: 'left' }));
  assert.deepEqual(await refreshed(client), [403, { error: 'You are not in this workspace' }]);
  assert.deepEqual(reports, []);
});

test('one limited to a project while the plan was pulled is given that project alone', async () => {
  const limited = { role: 'manager', access: { projects: ['site'] } } as const;
  const [client] = await whilePulling(({ setDana }) => setDana(limited));
  const [status, answer] = await refreshed(client);
  assert.deepEqual([status, projectsIn(answer)], [200, ['site']]);
});

test('one whose place stays as it was is given the plan the pull brought', async () => {
  const [client] = await whilePulling(() => Promise.resolve());
  const [status, answer] = await refreshed(client);
  assert.deepEqual([status, projectsIn(answer)], [200, ['site', 'app']]);
});

for (const answer of ['plan', 'summary'] as const) {
  test(`the client of one who left while the plan was pulled is told so, and no ${answer}`, async () => {
    const [client, { reports }] = await whilePulling(({ setDana }) => setDana({ state: 'left' }));
    assert.match(await toldBy(client, 'refresh_plan', { answer }), /^The person who allowed this client is not in/u);
    assert.deepEqual(reports, []);
  });
}

test('a client whose token ran out while the plan was pulled is told to renew it, not that its person left', async () => {
  const [client, { reports }] = await whilePulling(({ moment }) => {
    moment.at += 3601;
    return Promise.resolve();
  });
  assert.equal(await toldBy(client, 'refresh_plan'), WORN);
  assert.deepEqual(reports, []);
});

test("an agent whose workspace's key was replaced while the plan was pulled is told that the key works no more", async () => {
  const keys = new MemoryAgentKeys(keyDigest(KEY));
  const [client] = await whilePulling(async () => {
    await keys.replace(keyDigest('another'), makeKeySet(), 'mark-1');
  }, keys);
  const [status, told] = await readCall(await client.fetch(callWith(KEY, 'refresh_plan')));
  assert.deepEqual([status, JSON.stringify(told).includes(WORN)], [200, true]);
});

test('the client of one limited to a project while the plan was pulled is given that project alone', async () => {
  const limited = { role: 'manager', access: { projects: ['site'] } } as const;
  const [client] = await whilePulling(({ setDana }) => setDana(limited));
  assert.deepEqual(projectsIn(JSON.parse(await toldBy(client, 'refresh_plan'))), ['site']);
});

test('a client that works in two workspaces and is let out of one while its plan was pulled is told nothing of it', async () => {
  const { plan } = await services(folder(), new KeptReports());
  const refresh = (): Promise<Built> => {
    endIn(made.store, 'workspace-1');
    return plan.last();
  };
  const made = await lettingIn({}, { plan: Object.assign(plan, { refresh }) });
  await made.allow([IN_ACME, IN_QUILLBROOK]);
  await made.exchange();
  const params = { name: 'refresh_plan', arguments: { workspace: 'acme' } };
  const answer = await askedAt(made, { origin: HOME, token: 'secret-2' }, { method: 'tools/call', params });
  const [status, told] = await readCall(answer);
  assert.equal(status, 200);
  assert.match(JSON.stringify(told), /"text":"The person who allowed this client is not in the workspace/u);
});
