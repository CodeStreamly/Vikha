// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy asked for, or its link opened, while the plan is pulled: whoever asked is judged by what they and their client
 * may once the wait is over, and one who left by then is told of in no history.
 *
 * @remarks
 * Dana's agent asks over the workspace's own plan (`waitingAgent`), whose line each test holds.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { askedWhileHeld } from '../heldPlan.ts';
import { linkIn, openedBy, waitingAgent } from '../savingCopies.ts';
import { SERVER } from '../sharedCopy.ts';

/** Dana, a manager in Nadia's workspace. */
const MANAGER = { dana: { role: 'manager' } } as const;

/** Dana, who owns the copy by its name and may change the settings of Nadia's workspace, on a server. */
const COPY_OWNER = {
  owner: makeEmail('nadia'),
  namedOwner: makeEmail(),
  hosts: [SERVER],
  dana: { role: 'manager', access: { areas: { settings: 'edit' } } },
} as const;

/** Leaves as whoever opened the link with this does. */
const leavingBy = (leaving: AbortController) => (): void => {
  leaving.abort();
};

type Waiting = Awaited<ReturnType<typeof waitingAgent>>;

/** The answer to the link of a whole workspace, this done while it waits for the plan. */
async function openedPast(
  { client, save, plan }: Waiting,
  meanwhile: () => unknown,
  signal: AbortSignal | null = null,
): Promise<Response> {
  const link = linkIn(await save({ of: 'workspace' }));
  return askedWhileHeld(plan, () => openedBy(client.fetch, link, { signal }), meanwhile);
}

/** The answer to the link of everything, its file made and this done while whose it is waits for the plan. */
async function everythingPast(
  { client, save, plan, files }: Waiting,
  meanwhile: () => unknown,
  signal: AbortSignal | null = null,
): Promise<Response> {
  const made = Promise.withResolvers<undefined>();
  files.ready = made.promise.then(() => undefined);
  const answer = openedBy(client.fetch, linkIn(await save({ of: 'everything' })), { signal });
  await files.asked;
  return askedWhileHeld(
    plan,
    () => {
      made.resolve(undefined);
      return answer;
    },
    meanwhile,
  );
}

test('AC3: a client disconnected while its opened link waits for the plan is given nothing, and no line is kept', async () => {
  const agent = await waitingAgent(MANAGER);
  const answer = await openedPast(agent, () => agent.client.store.revokeGrant('client-2'));
  assert.deepEqual([answer.status, agent.links.lines], [404, []]);
});

test('AC2: a client that may only read by the time the plan has come is given the workspace still', async () => {
  const agent = await waitingAgent(MANAGER);
  const answer = await openedPast(agent, () => agent.client.store.setRights('client-2', 'read'));
  assert.deepEqual([answer.status, agent.links.lines.length], [200, 1]);
});

test.each([
  ['disconnected', ({ client }: Waiting) => client.store.revokeGrant('client-2')],
  ['left to read only', ({ client }: Waiting) => client.store.setRights('client-2', 'read')],
])('AC3: a client %s while the file of everything waits for the plan is not given it', async (_, lose) => {
  const agent = await waitingAgent(COPY_OWNER);
  const answer = await everythingPast(agent, () => lose(agent));
  assert.deepEqual([answer.status, agent.links.lines], [404, []]);
  await agent.files.left;
});

test('AC3: a client disconnected while it asks for a copy of a project is refused, and no link is made', async () => {
  const { client, save, plan, links } = await waitingAgent({ owner: makeEmail() });
  const [isRefused] = await askedWhileHeld(
    plan,
    () => save({ of: 'project', project: 'acmewebsite' }),
    () => client.store.revokeGrant('client-2'),
  );
  assert.deepEqual([isRefused, links.links.size], [true, 0]);
});

test('AC6: one who leaves before the file of the workspace is ready is told of in no history, and nothing is reported', async () => {
  const [agent, leaving] = [await waitingAgent(MANAGER), new AbortController()];
  const answer = await openedPast(agent, leavingBy(leaving), leaving.signal);
  assert.deepEqual([answer.status, agent.links.lines, agent.reports.reports], [499, [], []]);
});

test('AC6: one who leaves while whose the file of everything is waits for the plan is told of in no history', async () => {
  const [agent, leaving] = [await waitingAgent(COPY_OWNER), new AbortController()];
  const answer = await everythingPast(agent, leavingBy(leaving), leaving.signal);
  assert.deepEqual([answer.status, agent.links.lines, agent.reports.reports], [499, [], []]);
  await agent.files.left;
});
