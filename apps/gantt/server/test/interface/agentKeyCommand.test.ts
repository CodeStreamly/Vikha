// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The command `agent-key [address]` (#417): the copy's first workspace unless an address names another, and what it
 * says when there is none to issue for.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { MemoryAgentKeys, keyServed, SET_AT } from '../agentKeys.ts';
import { makeKeptWorkspace, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { agentKeyCommand } from '../../src/interface/agentKeyCommand.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import type { Services, ServedWorkspaces } from '../../src/interface/services.ts';

/** What the command says after a key. */
const TOLD = 'Shown once: connect an agent to /mcp with the header Authorization: Bearer <key>.';

/** One workspace of the copy: its services over keys of its own. */
interface Held {
  readonly services: Services;
  readonly keys: MemoryAgentKeys;
}

/** A workspace at this address, or with none an empty place for one. */
async function heldAt(address: string | null): Promise<Held> {
  const kept =
    address === null
      ? null
      : {
          ...makeKeptWorkspace({ settings: makeWorkspaceSettings({ owner: makeEmail() }) }),
          id: `${address}-1`,
          address,
        };
  const { copy } = await openCopy(new MemoryWorkspaces(kept));
  const keys = new MemoryAgentKeys('last');
  return {
    services: { ...(await services(folder(), new KeptReports())), ...keyServed(copy, keys), workspace: copy },
    keys,
  };
}

/** The copy whose first workspace is `first`, with `other` beside it, the oldest once the first is deleted. */
function copyOf(first: Held, other: Held): ServedWorkspaces {
  const all = [first, other].map((one) => one.services);
  const by = (is: (one: Services) => boolean): Services | null => all.find(is) ?? null;
  return {
    ...oneWorkspace(first.services),
    at: (address) =>
      Promise.resolve(by(({ workspace }) => workspace.held()?.address === address)?.workspace.held() ?? null),
    of: (id) => Promise.resolve(by(({ workspace }) => workspace.held()?.id === id)),
    registry: () => Promise.resolve(by(({ workspace }) => !workspace.isEmpty()) ?? first.services),
  };
}

/** The command run with these arguments: its exit code and what it said, a key as `<key>`. */
async function run(args: readonly string[], served: ServedWorkspaces): Promise<[number, string[]]> {
  const said: string[] = [];
  const code = await agentKeyCommand(args, served, (line) => said.push(line));
  return [code, said.map((line) => line.replace(/^Agent key: [A-Za-z0-9_-]{43}$/u, 'Agent key: <key>'))];
}

test('with no address the key is of the copy’s first workspace, set by the command, and the other’s stays', async () => {
  const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
  assert.deepEqual(await run([], copyOf(acme, lumen)), [0, ['Agent key: <key>', TOLD]]);
  assert.deepEqual(
    [acme.keys.by, acme.keys.digestKept === 'last', lumen.keys.digestKept],
    ['agent-key', false, 'last'],
  );
});

test('the command’s key is a line in the history of its workspace, by the command', async () => {
  const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
  await run(['lumen'], copyOf(acme, lumen));
  const line = { by: 'agent-key', comment: '', summary: 'Agent key: replaced' };
  assert.deepEqual([acme.keys.log, lumen.keys.log], [[], [line]]);
});

test('a key changed while the command ran stays, and the command says so', async () => {
  const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
  acme.keys.kept = () => Promise.resolve({ by: 'Dana', at: SET_AT, mark: 'mark-0' });
  const why = 'The agent key was changed meanwhile, so nothing was done: try again to see it as it is now';
  assert.deepEqual([await run([], copyOf(acme, lumen)), acme.keys.digestKept], [[1, [why]], 'last']);
});

test('a key that could not be kept is no refusal: the failure is handed on, and nothing is said', async () => {
  const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
  acme.keys.replace = () => Promise.reject(new Error('the database did not answer'));
  const said: string[] = [];
  const running = agentKeyCommand([], copyOf(acme, lumen), (line) => said.push(line));
  await assert.rejects(running, /^Error: the database did not answer$/u);
  assert.deepEqual([said, acme.keys.digestKept], [[], 'last']);
});

test('a copy that holds no workspace yet is said to, and no key is made', async () => {
  const empty = await heldAt(null);
  const why = 'This copy holds no workspace yet: sign in to make one, then do this again';
  assert.deepEqual([await run([], copyOf(empty, empty)), empty.keys.digestKept], [[1, [why]], 'last']);
});

test('with an address the key is of the workspace there, and the first’s stays', async () => {
  const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
  assert.deepEqual(await run(['lumen'], copyOf(acme, lumen)), [0, ['Agent key: <key>', TOLD]]);
  assert.deepEqual([acme.keys.digestKept, lumen.keys.by], ['last', 'agent-key']);
});

test.for(['quill', 'acme.vikha.example'])(
  'at %s there is no workspace: how to name one is said, and no key changes',
  async (address) => {
    const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
    const how = "name it by the first part of its address, acme for acme.<the copy's address>";
    assert.deepEqual(await run([address], copyOf(acme, lumen)), [
      1,
      [`No workspace of this copy is at ${address}: ${how}`],
    ]);
    assert.deepEqual([acme.keys.digestKept, lumen.keys.digestKept], ['last', 'last']);
  },
);

test('with the first workspace deleted beside another, the command asks for an address and takes it', async () => {
  const [acme, lumen] = [await heldAt('acme'), await heldAt('lumen')];
  await acme.services.workspace.remove({ by: { email: makeEmail() }, name: 'Acme' });
  const served = copyOf(acme, lumen);
  const why =
    "The copy's first workspace was deleted: name another, agent-key <address>, by the first part of its address, " +
    "acme for acme.<the copy's address>";
  assert.deepEqual([await run([], served), lumen.keys.digestKept], [[1, [why]], 'last']);
  assert.deepEqual(await run(['lumen'], served), [0, ['Agent key: <key>', TOLD]]);
});

test('more than one address is refused with how the command is used', async () => {
  const served = copyOf(await heldAt('acme'), await heldAt('lumen'));
  assert.deepEqual(await run(['acme', 'lumen'], served), [
    2,
    ["usage: node src/main.ts agent-key [the first part of a workspace's address]"],
  ]);
});
