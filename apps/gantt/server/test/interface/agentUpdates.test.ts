// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An update of the copy started through an agent: on a server only for the copy's owner, on its own machine from any
 * workspace of the copy, for whoever may edit its settings.
 *
 * @remarks
 * On a server the owner is asked for at each call as the store names them, so it is for a client they allowed in the
 * copy's first workspace, and never with a key, which names nobody.
 *
 * Dana allows the Acme Agent (`test/grantPeople.ts`); its access token is `secret-2`, the workspace's key `k3y`. The
 * client asks its person in a form, and hears yes. The copy of two workspaces is `test/sharedCopy.ts`, each with a key.
 */
import assert from 'node:assert/strict';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { test } from 'vitest';
import { z } from 'zod';
import { UpdateService } from '../../src/application/updates.ts';
import { agentServer } from '../../src/interface/agentTools.ts';
import { makeCaller, type Fetch } from '../agent.ts';
import { askingClient, called } from '../asking.ts';
import { KeptChannel } from '../channelFakes.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, type DanasClient } from '../grantPeople.ts';
import { makeRights } from '../rights.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MACHINE, makeAcme, SERVER, sharedCopy } from '../sharedCopy.ts';
import { buttonOf, FakeReleases, FakeUpdater, RUNNING } from '../updating.ts';

/** What the agent of anybody but the copy's owner reads. */
const REFUSED = 'Only the owner of this copy starts an update';

/** Dana's client on a copy on a server, and the updater of that copy. */
type OnServer = readonly [client: DanasClient, updater: FakeUpdater];

/** A copy on a server Dana owns, or, when Nadia does, administers: her client, let in to propose. */
async function onServer(dana: 'owner' | 'administrator'): Promise<OnServer> {
  const updater = new FakeUpdater();
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  const administrator = { role: 'manager', access: { areas: { settings: 'edit' } } } as const;
  const person = dana === 'owner' ? { owner: makeEmail() } : { dana: administrator };
  return [await danasClient('propose', { ...person, hosts: [SERVER], swapped: { updates } }), updater];
}

/** The calls of Dana's client, holding its access token. */
function asDanas({ fetch }: DanasClient): Fetch {
  return (request) => {
    const headers = new Headers(request.headers);
    headers.set('Authorization', 'Bearer secret-2');
    return fetch(new Request(request, { headers }));
  };
}

/** An update asked for by a client whose person says yes: its answer, whether it is an error, how often it was asked. */
async function asked(fetch: Fetch): Promise<[string, boolean, number]> {
  const asking = await askingClient(fetch, { form: {} }, { action: 'accept', content: { confirm: true } });
  const [text, isError] = await called(asking, 'start_update', { version: '1.5.0' });
  return [text, isError, asking.asked.length];
}

test('on a server the client of the copy’s owner starts an update once they say yes', async () => {
  const [client, updater] = await onServer('owner');
  const [, isError, times] = await asked(asDanas(client));
  assert.deepEqual([isError, times, updater.started], [false, 1, ['1.5.0']]);
});

test('on a server the client of the first workspace’s administrator starts none, and its person is not asked', async () => {
  const [client, updater] = await onServer('administrator');
  assert.deepEqual([await asked(asDanas(client)), updater.started], [[REFUSED, true, 0], []]);
});

test('an owner the store no longer names starts none, the yes said after another took their place included', async () => {
  const [before, updater] = await onServer('owner');
  const replacing: Fetch = async (request) => {
    const isUpdate = (await request.clone().text()).includes('"start_update"');
    const answer = await asDanas(before)(request);
    if (isUpdate) before.workspaces.kept = makeAcme('omar');
    return answer;
  };
  const [during, after] = [await asked(replacing), await asked(asDanas(before))];
  assert.deepEqual([during, after, updater.started], [[REFUSED, true, 1], [REFUSED, true, 0], []]);
});

test('on a server the workspace’s key starts no update', async () => {
  const [client, updater] = await onServer('owner');
  assert.deepEqual([await asked(client.fetch), updater.started], [[REFUSED, true, 0], []]);
});

/** What an agent of another workspace reads on a server when it asks for the copy's updates. */
const ELSEWHERE =
  "The copy's updates belong to its first workspace: this client works in another one of the copy's workspaces";

/** What the holder of this fetch reads when it asks for the copy's updates: its text, and whether it is an error. */
async function readUpdates(fetch: Fetch): Promise<[string, boolean]> {
  return called(await askingClient(fetch, null, { action: 'decline' }), 'read_updates');
}

test('on a server an agent of another workspace neither reads the copy’s updates nor starts one', async () => {
  const { agentOf, updater } = await sharedCopy(SERVER);
  const answers = [await readUpdates(agentOf('lumen')), await asked(agentOf('lumen'))];
  assert.deepEqual(
    [answers, updater.started],
    [
      [
        [ELSEWHERE, true],
        [ELSEWHERE, true, 0],
      ],
      [],
    ],
  );
});

test('on a server a client of another workspace starts none, though its person is the copy’s owner', async () => {
  const updater = new FakeUpdater();
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  const served = { ...(await services(folder(), new KeptReports())), updates };
  const caller = makeCaller({ isOwner: false, canReachCopy: false });
  const handler = createMcpHandler(() => agentServer([{ services: served, caller, noteUse: () => Promise.resolve() }]));
  const answer = await asked((request) => handler.fetch(request));
  assert.deepEqual([answer, updater.started], [[ELSEWHERE, true, 0], []]);
});

/** The channel, who chose it and when, as an agent of a caller with these answers about the copy reads it. */
async function channelRead(over: Parameters<typeof makeCaller>[0]): Promise<unknown> {
  const channels = new KeptChannel({ channel: 'edge', by: 'Nadia', at: '2026-12-20T15:00:00Z' });
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { channels }));
  const served = { ...(await services(folder(), new KeptReports())), updates };
  const place = { services: served, caller: makeCaller(over), noteUse: () => Promise.resolve() };
  const handler = createMcpHandler(() => agentServer([place]));
  const [text] = await readUpdates((request) => handler.fetch(request));
  return z.object({ channel: z.unknown() }).parse(JSON.parse(text)).channel;
}

test('an agent is told who chose the channel only for the copy’s owner who may edit the settings', async () => {
  const [owns, not] = [() => Promise.resolve(true), () => Promise.resolve(false)];
  const reader = makeRights({ role: 'member' });
  assert.deepEqual(
    [
      await channelRead({ ownsCopy: owns }),
      await channelRead({ ownsCopy: not }),
      await channelRead({ ownsCopy: owns, rights: reader }),
    ],
    [
      { value: 'edge', locked: false, by: 'Nadia', at: '2026-12-20T15:00:00Z' },
      { value: 'edge', locked: false, by: null, at: null },
      { value: 'edge', locked: false, by: null, at: null },
    ],
  );
});

test('on its own machine an agent of any workspace reads the copy’s updates and starts the copy’s one', async () => {
  const { agentOf, updater } = await sharedCopy(MACHINE);
  const [acmes, lumens] = [await readUpdates(agentOf('acme')), await readUpdates(agentOf('lumen'))];
  const [, isError, times] = await asked(agentOf('lumen'));
  assert.deepEqual([lumens, lumens[1]], [acmes, false]);
  assert.deepEqual([isError, times, updater.started], [false, 1, ['1.5.0']]);
});

test('on its own machine the client of one who may not edit the settings starts none and asks nothing', async () => {
  const updater = new FakeUpdater();
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  const client = await danasClient('propose', { swapped: { updates } });
  const refused = 'The person who allowed this client may not edit the settings of this workspace';
  assert.deepEqual([await asked(asDanas(client)), updater.started], [[refused, true, 0], []]);
});

test('a copy that cannot say who owns it starts nothing, tells the agent no detail and reports it', async () => {
  const [updater, reporter] = [new FakeUpdater(), new KeptReports()];
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  const served = { ...(await services(folder(), reporter)), updates };
  const down = new Error('The database is down');
  const caller = makeCaller({ isOwner: false, ownsCopy: () => Promise.reject(down) });
  const handler = createMcpHandler(() => agentServer([{ services: served, caller, noteUse: () => Promise.resolve() }]));
  const answer = await asked((request) => handler.fetch(request));
  assert.deepEqual(
    [answer, updater.started, reporter.reports],
    [['Something went wrong on the server', true, 0], [], [[down, { source: 'mcp' }]]],
  );
});
