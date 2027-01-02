// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's agent key in its owner's hands (#417): issued, replaced and removed, by the owner alone and only as
 * they saw it, each act answered with its key once and written into the workspace's history without it.
 *
 * @remarks
 * Dana is on the workspace's team; Omar is not in it unless a test lets him in.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState } from '@vikha/domain';
import { test } from 'vitest';
import { AgentKeyRefusedError, AgentKeyService } from '../../src/application/agentKey.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { CountingSecrets } from '../access.ts';
import { MemoryAgentKeys, SET_AT } from '../agentKeys.ts';
import { makeSeedTeam, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** Nadia, who owns the workspace, her email as her account writes it. */
const NADIA = { name: 'Nadia', email: makeEmail('Nadia') };

/** Omar, who does not. */
const OMAR = { name: 'Omar', email: makeEmail('omar') };

/** Dana, who does not either, and is in it. */
const DANA = { name: 'Dana', email: makeEmail('Dana') };

/** What a member who is not the owner is told. */
const NOT_OWNER = { kind: 'notOwner', message: "Only the workspace's owner manages its agent key" };

/** What the owner of a deleted workspace is told, and whoever is not in the one there is. */
const GONE = { kind: 'gone', message: 'There is no such workspace, or you are not in it' };

/** What the owner whose page saw another key than the one kept is told, whichever the act. */
const CHANGED = {
  kind: 'changed',
  message: 'The agent key was changed meanwhile, so nothing was done: try again to see it as it is now',
};

/** The key's use cases in Nadia's workspace over these keys, its history's lines read at each call. */
async function makeOpened(keys = new MemoryAgentKeys()) {
  const settings = makeWorkspaceSettings({ owner: makeEmail('nadia'), team: makeSeedTeam() });
  const [{ copy, store }, members] = [await openKeptCopy({ settings }), new MemoryMembers()];
  const team = new TeamAccess(copy, members);
  const service = new AgentKeyService({ keys, workspace: copy, team, secrets: new CountingSecrets() });
  return { service, keys, copy, store, members, lines: () => keys.log.map(({ by, summary }) => `${by} ${summary}`) };
}

/** What a refused act or read says; the failure itself when it is no refusal. */
function toldBy(reason: unknown): unknown {
  return reason instanceof AgentKeyRefusedError ? { kind: reason.kind, message: reason.message } : reason;
}

/** What the person is told by the read and by each act, in the order kept, issued, replaced, removed; null where none refused. */
async function refusedAll(service: AgentKeyService, person: typeof OMAR): Promise<unknown[]> {
  const acts = [service.issue(person, null), service.replace(person, 'mark-1'), service.remove(person, 'mark-1')];
  return Promise.all([service.kept(person), ...acts].map((answer) => answer.then(() => null, toldBy)));
}

test('a workspace with no key says none, and the first one issued is kept as its digest, by whom and when', async () => {
  const { service, keys } = await makeOpened();
  const before = await service.kept(NADIA);
  const issued = await service.issue(NADIA, null);
  const kept = { by: 'Nadia', at: SET_AT, mark: 'mark-1' };
  assert.deepEqual([before, issued, keys.digestKept], [null, { key: 'secret-1', kept }, 'sha:secret-1']);
  assert.deepEqual(await service.kept(NADIA), kept);
});

test('a replaced key gives way to the new one, which has a mark of its own', async () => {
  const { service, keys } = await makeOpened(new MemoryAgentKeys('sha:before'));
  assert.deepEqual(await service.replace(NADIA, 'mark-1'), {
    key: 'secret-1',
    kept: { by: 'Nadia', at: SET_AT, mark: 'mark-2' },
  });
  assert.deepEqual([keys.digestKept, keys.by], ['sha:secret-1', 'Nadia']);
});

test('a removed key is kept no more, and another is issued after it', async () => {
  const { service, keys } = await makeOpened(new MemoryAgentKeys('sha:before'));
  await service.remove(NADIA, 'mark-1');
  assert.equal(keys.digestKept, null);
  assert.equal((await service.issue(NADIA, null)).key, 'secret-1');
});

test.for<[string, (service: AgentKeyService) => Promise<unknown>]>([
  ['a first key, by a page that saw none', (service) => service.issue(NADIA, null)],
  ['a first key, by a page that saw this one', (service) => service.issue(NADIA, 'mark-1')],
  ['the next key, by a page that saw another', (service) => service.replace(NADIA, 'mark-0')],
  ['the next key, by a page that saw none', (service) => service.replace(NADIA, null)],
  ['a removal, by a page that saw another', (service) => service.remove(NADIA, 'mark-0')],
  ['a removal, by a page that saw none', (service) => service.remove(NADIA, null)],
])('where a key is kept, %s is refused as changed: the one kept stays, with no line', async ([, act]) => {
  const { service, keys, lines } = await makeOpened(new MemoryAgentKeys('sha:before'));
  await assert.rejects(act(service), CHANGED);
  assert.deepEqual([keys.digestKept, lines()], ['sha:before', []]);
});

test.for<[string, (service: AgentKeyService) => Promise<unknown>]>([
  ['a first key, by a page that saw one', (service) => service.issue(NADIA, 'mark-1')],
  ['the next key, by a page that saw one', (service) => service.replace(NADIA, 'mark-1')],
  ['the next key, by a page that saw none', (service) => service.replace(NADIA, null)],
  ['a removal, by a page that saw one', (service) => service.remove(NADIA, 'mark-1')],
  ['a removal, by a page that saw none', (service) => service.remove(NADIA, null)],
])('where no key is kept, %s is refused as changed, and none is made', async ([, act]) => {
  const { service, keys, lines } = await makeOpened();
  await assert.rejects(act(service), { name: 'AgentKeyRefusedError', ...CHANGED });
  assert.deepEqual([keys.digestKept, lines()], [null, []]);
});

test('of two acts at once by pages that saw the same key one is done, and the other is refused as changed', async () => {
  const { service, keys, lines } = await makeOpened(new MemoryAgentKeys('sha:before'));
  const [first, second] = await Promise.allSettled([service.replace(NADIA, 'mark-1'), service.remove(NADIA, 'mark-1')]);
  assert.deepEqual([first.status, second.status], ['fulfilled', 'rejected']);
  assert.deepEqual([keys.digestKept, lines()], ['sha:secret-1', ['nadia@acme.example Agent key: replaced']]);
});

test('of two first keys issued at once one is kept, and it is the one answered', async () => {
  const { service, keys, lines } = await makeOpened();
  const answers = [service.issue(NADIA, null), service.issue(NADIA, null)];
  const made = await Promise.all(answers.map((answer) => answer.then(({ key }) => key, toldBy)));
  assert.deepEqual([made, keys.digestKept], [['secret-1', CHANGED], 'sha:secret-1']);
  assert.deepEqual(lines(), ['nadia@acme.example Agent key: issued']);
});

test('each act is a line in the workspace’s history, which holds no key and changes nothing else', async () => {
  const { service, keys, store, lines } = await makeOpened();
  const before = store.kept;
  await service.issue(NADIA, null);
  await service.replace(NADIA, 'mark-1');
  await service.remove(NADIA, 'mark-2');
  assert.deepEqual(lines(), [
    'nadia@acme.example Agent key: issued',
    'nadia@acme.example Agent key: replaced',
    'nadia@acme.example Agent key: removed',
  ]);
  assert.deepEqual([JSON.stringify(keys.log).includes('secret-'), store.kept, store.log], [false, before, []]);
});

test.for([
  ['AC2: a member who is not the owner', 'as such', DANA, NOT_OWNER],
  ['AC1: whoever is not in the workspace', 'as of none', OMAR, GONE],
] as const)('%s is refused the read and every act %s, and the key kept stays', async ([, , person, refused]) => {
  const { service, keys, lines } = await makeOpened(new MemoryAgentKeys('sha:before'));
  assert.deepEqual(await refusedAll(service, person), [refused, refused, refused, refused]);
  assert.deepEqual([keys.digestKept, lines()], ['sha:before', []]);
});

test.for<[MemberState, unknown]>([
  ['active', NOT_OWNER],
  ['invited', GONE],
  ['left', GONE],
])('AC1, AC2: Omar, kept as %s, is refused by whether they are in the workspace', async ([state, refused]) => {
  const { service, members } = await makeOpened();
  const member = workspaceMember({ email: OMAR.email, person: null, role: 'manager', state });
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  assert.deepEqual(await refusedAll(service, OMAR), [refused, refused, refused, refused]);
});

test('the owner is the one the store names now, not the one it named when the workspace was opened', async () => {
  const { service, store } = await makeOpened();
  assert.ok(store.kept);
  store.kept = { ...store.kept, settings: makeWorkspaceSettings({ owner: OMAR.email }) };
  await assert.rejects(service.issue(NADIA, null), NOT_OWNER);
  assert.equal((await service.issue(OMAR, null)).key, 'secret-1');
});

test('in a deleted workspace the read and every act are refused as gone, and nothing is kept', async () => {
  const { service, keys, copy } = await makeOpened();
  await copy.remove({ by: { email: NADIA.email }, name: 'Acme' });
  assert.deepEqual(await refusedAll(service, NADIA), [GONE, GONE, GONE, GONE]);
  assert.equal(keys.digestKept, null);
});

test('a workspace deleted after its owner was checked and before the write refuses every act as gone', async () => {
  const { service, keys, lines } = await makeOpened(new MemoryAgentKeys('sha:before'));
  keys.isGone = true;
  const [, ...acts] = await refusedAll(service, NADIA);
  assert.deepEqual([acts, lines()], [[GONE, GONE, GONE], []]);
});

test('the copy’s command sets a first key, then one in place of it, each a line of its own', async () => {
  const { service, keys, lines } = await makeOpened();
  const made = [await service.anew('agent-key'), await service.anew('agent-key')];
  assert.deepEqual([made, keys.digestKept, keys.by], [['secret-1', 'secret-2'], 'sha:secret-2', 'agent-key']);
  assert.deepEqual(lines(), ['agent-key Agent key: issued', 'agent-key Agent key: replaced']);
});

test('a key the owner issues while the command makes one stays, and the command is told so', async () => {
  const { service, keys, lines } = await makeOpened();
  const read = keys.kept.bind(keys);
  keys.kept = async () => {
    const kept = await read();
    await service.issue(NADIA, null);
    return kept;
  };
  await assert.rejects(service.anew('agent-key'), CHANGED);
  assert.deepEqual([keys.by, lines()], ['Nadia', ['nadia@acme.example Agent key: issued']]);
});
