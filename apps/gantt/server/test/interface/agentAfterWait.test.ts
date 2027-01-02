// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent's call goes by the rights its person has once the whole call has come, and what it picks from the tracker by
 * those they have once the tracker has answered.
 *
 * @remarks
 * Dana's client works in Nadia's workspace, where Dana is a manager until each test changes her place.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { StoreAwayError } from '../../src/application/ports.ts';
import { callWith, readCall, toolsWith } from '../authorizing.ts';
import { danasClient, danasClientOver, danasPlanClient, toldBy, type DanasClient } from '../grantPeople.ts';
import { answeredAfter } from '../heldBody.ts';
import { answeringAfter, makePicking, pickerOf } from '../picking.ts';
import { makeEmptyPlan } from '../planning.ts';
import { KeptReports } from '../serving.ts';

/** What a client whose person is no longer in the workspace is told. */
const LEFT = {
  error: 'invalid_token',
  error_description:
    'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again',
};

/** What a client whose token opens nothing any more is told. */
const WORN = {
  error: 'invalid_token',
  error_description: 'This token or key works no longer: renew the token, or take the key the workspace has now',
};

test('a call that ends after its person left is refused as one of a client with no place, and nothing is reported', async () => {
  const reports = new KeptReports();
  const client = await danasClient('propose', { dana: { role: 'manager' }, swapped: { reporter: reports } });
  const left = (): Promise<void> => client.setDana({ state: 'left' });
  const answer = await answeredAfter(client.fetch, callWith('secret-2', 'read_plan'), left);
  assert.equal(answer.status, 401);
  assert.deepEqual([await answer.json(), reports.reports], [LEFT, []]);
});

test('a call that ends after its token ran out is refused as one of a token to renew', async () => {
  const client = await danasClient('propose', { dana: { role: 'manager' } });
  const answer = await answeredAfter(client.fetch, callWith('secret-2', 'read_plan'), () => {
    client.moment.at += 3601;
    return Promise.resolve();
  });
  assert.equal(answer.status, 401);
  assert.deepEqual(await answer.json(), WORN);
});

/** Dana's client, and what happens while its next call waits for the plan. */
async function waitingClient(): Promise<{ client: DanasClient; during: (what: () => Promise<void>) => void }> {
  let meanwhile = (): Promise<void> => Promise.resolve();
  const last = async () => {
    await meanwhile();
    return { plan: makeEmptyPlan(), notes: [] };
  };
  const client = await danasClientOver(last, { role: 'manager' });
  return {
    client,
    during: (what) => {
      meanwhile = what;
    },
  };
}

test('a call whose client is let go while it waits for the plan is refused as the next one is', async () => {
  const { client, during } = await waitingClient();
  during(async () => {
    await client.store.revokeGrant('client-2');
  });
  const answer = await client.fetch(callWith('secret-2', 'read_plan'));
  assert.deepEqual([answer.status, await answer.json()], [401, WORN]);
  assert.equal((await client.fetch(callWith('secret-2', 'read_plan'))).status, 401);
});

test('a call that records, of a client that may only read by the time the plan has come, is refused', async () => {
  const { client, during } = await waitingClient();
  during(async () => {
    await client.store.setRights('client-2', 'read');
  });
  const asked = { title: 'Call Acme', project: 'site', by: 'dev-1', comment: 'agreed' };
  assert.match(await toldBy(client, 'create_task', asked), /^This client may only read/u);
});

test('a call that ends after its person was limited reads the plan as they see it then', async () => {
  const project = { id: 'site', name: 'Site', priority: 1, team: [] };
  const client = await danasPlanClient(makeEmptyPlan({ projects: [project] }), { role: 'manager' });
  const limited = { role: 'manager', access: { projects: ['elsewhere'] } } as const;
  const answer = await answeredAfter(client.fetch, callWith('secret-2', 'read_plan'), () => client.setDana(limited));
  const [status, told] = await readCall(answer);
  assert.deepEqual([status, JSON.stringify(told).includes('Site')], [200, false]);
});

test('a call that finds the store away once it has come is answered 503, and that is reported once', async () => {
  const [reports, away] = [new KeptReports(), new StoreAwayError('The database is away')];
  const client = await danasClient('read', { dana: { role: 'manager' }, swapped: { reporter: reports } });
  const { status } = await answeredAfter(client.fetch, callWith('secret-2', 'read_plan'), () => {
    client.members.kept = () => Promise.reject(away);
    return Promise.resolve();
  });
  assert.deepEqual([status, reports.reports.map(([error]) => error)], [503, [away]]);
});

test('a call whose person stays in is answered however long it takes to come', async () => {
  const client = await danasClient('read', { dana: { role: 'manager' } });
  const answer = await answeredAfter(client.fetch, toolsWith('secret-2'), () => Promise.resolve());
  assert.equal(answer.status, 200);
});

test.each([
  ['is made for', 'create_project', { tracker: 'LUM', by: 'dev-1', comment: 'agreed' }],
  ['is told to', 'read_tracker_projects', {}],
])('a project of the tracker %s nobody who left while it answered', async (_, tool, args) => {
  const picking = await makePicking();
  const client = await pickerOf(picking);
  answeringAfter(picking.jira, () => client.setDana({ state: 'left' }));
  assert.match(await toldBy(client, tool, args), /^The person who allowed this client is not in/u);
  assert.deepEqual(picking.memory.projects.known, []);
});

test.each([
  [
    'whose person makes no projects any more',
    (client: DanasClient) => client.setDana({ role: 'member' }),
    /^Only someone who may make projects/u,
  ],
  [
    'that may only read by then',
    async (client: DanasClient) => {
      await client.store.setRights('client-2', 'read');
    },
    /^This client may only read/u,
  ],
])('a project of the tracker is made for no client %s once the tracker has answered', async (_, meanwhile, refused) => {
  const picking = await makePicking();
  const client = await pickerOf(picking);
  answeringAfter(picking.jira, () => meanwhile(client));
  assert.match(await toldBy(client, 'create_project', { tracker: 'LUM', by: 'dev-1', comment: 'agreed' }), refused);
  assert.deepEqual(picking.memory.projects.known, []);
});
