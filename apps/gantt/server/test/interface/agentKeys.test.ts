// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's agent key over HTTP (#417), in a copy two companies share: the owner of either one, and nobody else,
 * reads whether it is kept, issues it, replaces it and removes it, each key answered once and the last one refused, and
 * only while it is the key their page saw.
 *
 * @remarks
 * Each answer is compared with a value of the shape the page takes (`AgentKeyState` of `@vikha/domain`).
 */
import assert from 'node:assert/strict';
import type { AgentKeyState } from '@vikha/domain';
import { test } from 'vitest';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { keyServed, MemoryAgentKeys, SET_AT } from '../agentKeys.ts';
import { toolsWith } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { ACME, enterAt, HOME, hostBrowser, QUILLBROOK } from '../hostBrowser.ts';
import { makeAcme, SERVER, sharedCopy } from '../sharedCopy.ts';
import { makeSignedInApp, sendingAsDana } from '../signedIn.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof sharedCopy>>;

/** Lumen Works' key, the workspace beside the copy's first. */
const LUMENS = '/api/workspaces/lumen-1/agent-key';

/** Acme's, the copy's first. */
const ACMES = '/api/workspaces/workspace-1/agent-key';

/** Every way the key is asked for. */
const METHODS = ['GET', 'POST', 'PUT', 'DELETE'] as const;

/** What a member who is not the owner is answered. */
const NOT_OWNER = [403, { error: "Only the workspace's owner manages its agent key", kind: 'notOwner' }];

/** What is answered of a workspace there is none of, and of one the person is not in. */
const GONE = [410, { error: 'There is no such workspace, or you are not in it', kind: 'gone' }];

/** What the owner whose page saw another key than the one kept is answered. */
const CHANGED = [
  409,
  {
    error: 'The agent key was changed meanwhile, so nothing was done: try again to see it as it is now',
    kind: 'changed',
  },
];

/** Lumen's key by an act of a page that saw the first one the copy keeps for it, `mark-1`. */
const SEEN = `${LUMENS}?seen=mark-1`;

/** Lumen's state as the page takes it, no key kept unless given. */
function makeState(over: Partial<AgentKeyState> = {}): AgentKeyState {
  return { state: 'none', set: null, mark: null, address: 'https://vikha.acme.example/mcp', ...over };
}

/** The key an answer holds; empty when it holds none. */
function keyIn(body: unknown): string {
  return typeof body === 'object' && body !== null && 'key' in body ? String(body.key) : '';
}

/** What stands for a key in an answer compared: a key is another at each run. */
const KEY = '<key>';

/** The answer with its key, if it holds one, as {@link KEY}. */
function hidden(body: unknown): unknown {
  return typeof body === 'object' && body !== null && 'key' in body ? { ...body, key: KEY } : body;
}

/** The status `/mcp` answers to the holder of this key. */
async function opens({ agentWith }: Copy, key: string): Promise<number> {
  return (await agentWith(key)(toolsWith(key))).status;
}

test('the owner reads a key from before it was recorded who set it, and of a removed one that there is none', async () => {
  const { send } = await sharedCopy();
  const kept = await send('lee', ['GET', LUMENS]);
  const removed = await send('lee', ['DELETE', SEEN]);
  assert.deepEqual(
    [kept, removed, await send('lee', ['GET', LUMENS])],
    [
      [200, makeState({ state: 'kept', mark: 'mark-1' })],
      [200, makeState()],
      [200, makeState()],
    ],
  );
});

test('a key issued is answered once, with who set it and when, and it opens its workspace to an agent', async () => {
  const copy = await sharedCopy();
  await copy.send('lee', ['DELETE', SEEN]);
  const [status, body] = await copy.send('lee', ['POST', LUMENS]);
  const key = keyIn(body);
  const state = makeState({ state: 'kept', set: { by: 'lee', at: SET_AT }, mark: 'mark-2' });
  assert.match(key, /^[A-Za-z0-9_-]{43}$/u);
  assert.deepEqual([status, body, await copy.send('lee', ['GET', LUMENS])], [200, { ...state, key }, [200, state]]);
  assert.equal(await opens(copy, key), 200);
});

test('a replaced key is refused from then on, and the new one opens the workspace', async () => {
  const copy = await sharedCopy();
  const before = await opens(copy, 'lumen-k3y');
  const [status, body] = await copy.send('lee', ['PUT', SEEN]);
  assert.deepEqual([before, status], [200, 200]);
  assert.deepEqual([await opens(copy, 'lumen-k3y'), await opens(copy, keyIn(body))], [401, 200]);
});

test('a removed key is refused from then on, and the other workspace’s goes on working', async () => {
  const copy = await sharedCopy();
  const [status] = await copy.send('lee', ['DELETE', SEEN]);
  assert.deepEqual([status, await opens(copy, 'lumen-k3y'), await opens(copy, 'acme-k3y')], [200, 401, 200]);
});

test.for([
  ['POST', LUMENS],
  ['POST', SEEN],
  ['PUT', `${LUMENS}?seen=mark-2`],
  ['PUT', LUMENS],
  ['DELETE', `${LUMENS}?seen=mark-2`],
  ['DELETE', LUMENS],
] as const)(
  '%s %s, by a page that did not see the key kept, is refused as changed and the key works on',
  async (what) => {
    const copy = await sharedCopy();
    assert.deepEqual(await copy.send('lee', what), CHANGED);
    assert.deepEqual([await opens(copy, 'lumen-k3y'), copy.keyLines()], [200, []]);
  },
);

test.for(['PUT', 'DELETE'])('%s of a key removed meanwhile is refused as changed, and none is made', async (method) => {
  const copy = await sharedCopy();
  await copy.send('lee', ['DELETE', SEEN]);
  assert.deepEqual(await copy.send('lee', [method, SEEN]), CHANGED);
  assert.deepEqual(await copy.send('lee', ['GET', LUMENS]), [200, makeState()]);
});

test('an act is answered from what it kept itself, whatever reading the key would say by then', async () => {
  const answers: [number, unknown, boolean | ''][] = [];
  for (const [method, seen] of [
    ['POST', ''],
    ['PUT', '?seen=mark-1'],
    ['DELETE', '?seen=mark-1'],
  ] as const) {
    const keys = new MemoryAgentKeys(method === 'POST' ? null : 'before');
    keys.kept = () => Promise.reject(new Error('Connection terminated unexpectedly'));
    const [{ copy }, owner] = [await openKeptCopy(), makeEmail()];
    await copy.enter(owner);
    const ask = sendingAsDana(await makeSignedInApp(owner, new MemoryMembers(), { swapped: keyServed(copy, keys) }));
    const [status, body] = await ask(`${ACMES}${seen}`, method);
    answers.push([status, body, keys.digestKept === null ? '' : keys.digestKept === keyDigest(keyIn(body))]);
  }
  const address = 'http://127.0.0.1/mcp';
  const kept = { state: 'kept', set: { by: 'Dana', at: SET_AT }, address, key: KEY };
  assert.deepEqual(
    answers.map(([status, body, isItsOwn]) => [status, hidden(body), isItsOwn]),
    [
      [200, { ...kept, mark: 'mark-1' }, true],
      [200, { ...kept, mark: 'mark-2' }, true],
      [200, makeState({ address }), ''],
    ],
  );
});

test.for([
  ['omar', NOT_OWNER],
  ['dana', NOT_OWNER],
  ['lee', GONE],
  ['ola', GONE],
] as const)(
  '%s, who does not own Acme, is refused its key whatever is asked, and it goes on working',
  async ([who, refused]) => {
    const copy = await sharedCopy();
    const answers: unknown[] = [];
    for (const method of METHODS) answers.push(await copy.send(who, [method, ACMES]));
    assert.deepEqual(answers, [refused, refused, refused, refused]);
    assert.deepEqual([await opens(copy, 'acme-k3y'), copy.keyLines()], [200, []]);
  },
);

test('the key is of the workspace the path names, whichever one is open in the browser', async () => {
  const copy = await sharedCopy();
  copy.store.kept = makeAcme('lee');
  const [status] = await copy.send('lee', ['DELETE', SEEN, 'workspace-1']);
  assert.deepEqual([status, await opens(copy, 'lumen-k3y'), await opens(copy, 'acme-k3y')], [200, 401, 200]);
});

test('with the copy’s first workspace deleted, the owner of the other issues its key and an agent works with it', async () => {
  const copy = await sharedCopy();
  await copy.send('lee', ['DELETE', SEEN]);
  await copy.first.remove({ by: { email: makeEmail('nadia') }, name: 'Acme' });
  const [status, body] = await copy.send('lee', ['POST', LUMENS]);
  assert.deepEqual([status, await opens(copy, keyIn(body))], [200, 200]);
  assert.deepEqual(await copy.send('nadia', ['GET', ACMES]), GONE);
});

test('of a workspace the copy never held, whatever is asked is answered as of a deleted one', async () => {
  const { send } = await sharedCopy();
  const answers: unknown[] = [];
  for (const method of METHODS) answers.push(await send('nadia', [method, '/api/workspaces/none-1/agent-key']));
  assert.deepEqual(answers, [GONE, GONE, GONE, GONE]);
});

test('nobody signed in, and an agent with the key itself, are told to enter first', async () => {
  const { app, agentOf } = await sharedCopy();
  const headers = { Host: SERVER };
  const asked = (method: string): Request => new Request(`https://${SERVER}${ACMES}`, { method, headers });
  const statuses: number[] = [];
  for (const method of METHODS) {
    statuses.push((await app.fetch(asked(method))).status, (await agentOf('acme')(asked(method))).status);
  }
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 401, 401, 401]);
});

test('nobody entered on the copy’s own machine, at its own address, is told to enter first whatever is asked', async () => {
  const browser = await hostBrowser();
  const answers: unknown[] = [];
  for (const method of METHODS) {
    const { status, body } = await browser.ask(`${HOME}${ACMES}`, { method });
    answers.push([status, body]);
  }
  const told = [401, { error: 'Enter first' }];
  assert.deepEqual(answers, [told, told, told, told]);
});

test('each act is a line in the history of its own workspace, by the person', async () => {
  const { send, keyLines } = await sharedCopy();
  await send('lee', ['PUT', SEEN]);
  await send('lee', ['DELETE', `${LUMENS}?seen=mark-2`]);
  await send('lee', ['POST', LUMENS]);
  const by = `lumen-1, ${makeEmail('lee')}: Agent key: `;
  assert.deepEqual(keyLines(), [`${by}replaced`, `${by}removed`, `${by}issued`]);
});

test('agents of every workspace connect at the copy’s own address, whichever address it is read at', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const answers = [await browser.ask(`${HOME}${ACMES}`), await browser.ask(`${ACME}${ACMES}`)];
  const state = { state: 'none', set: null, mark: null, address: `${HOME}/mcp` };
  assert.deepEqual(
    answers.map(({ status, body }) => [status, body]),
    [
      [200, state],
      [200, state],
    ],
  );
});

test('at one workspace’s address the key of another is refused to its own owner, and none is made', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const { status, body } = await browser.ask(`${QUILLBROOK}${ACMES}`, { method: 'POST' });
  const told = { error: 'You are not in the workspace at this address', reason: 'not-a-member' };
  assert.deepEqual([status, body], [403, told]);
  const { body: after } = await browser.ask(`${ACME}${ACMES}`);
  assert.partialDeepStrictEqual(after, { state: 'none' });
});

test('a key the database fails to read is a 500, never told as a refusal or as none kept', async () => {
  const [{ copy }, owner, keys] = [await openKeptCopy(), makeEmail(), new MemoryAgentKeys('last')];
  await copy.enter(owner);
  keys.kept = () => Promise.reject(new Error('the database did not answer'));
  const ask = sendingAsDana(await makeSignedInApp(owner, new MemoryMembers(), { swapped: keyServed(copy, keys) }));
  const [status, body] = await ask(ACMES);
  assert.partialDeepStrictEqual([status, body], [500, { error: 'Something went wrong on the server' }]);
});
