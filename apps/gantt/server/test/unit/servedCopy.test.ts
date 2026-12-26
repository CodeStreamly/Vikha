// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace a request is served from when what named it is gone: a workspace deleted since is no workspace. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { AgentWorkspaces } from '../../src/application/accessPorts.ts';
import { ServedCopy } from '../../src/servedCopy.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy } from '../naming.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** A copy over this store where every address and the oldest workspace name this id, and every credential too unless told. */
async function makeServed(
  store: MemoryWorkspaces,
  id: string,
  of: AgentWorkspaces['of'] = () => Promise.resolve(id),
): Promise<ServedCopy> {
  const [{ workspaces }, base] = [await openNamedCopy(store), await services(folder(), new KeptReports())];
  const named = (): Promise<string> => Promise.resolve(id);
  const agents: AgentWorkspaces = { of, oldest: named };
  return new ServedCopy(workspaces, (workspace) => ({ ...base, workspace }), {
    agents,
    addresses: { idAt: named, enteredLast: named },
  });
}

test('a workspace deleted since its address or credential was read is served to nobody', async () => {
  const served = await makeServed(new MemoryWorkspaces(makeKeptWorkspace()), 'gone-1');
  assert.deepEqual([await served.at('gone'), await served.forKey('digest-1')], [null, null]);
});

test('clients register in the copy’s first workspace, held or not when the oldest is gone', async () => {
  const held = await makeServed(new MemoryWorkspaces(makeKeptWorkspace()), 'gone-1');
  const empty = await makeServed(new MemoryWorkspaces(), 'gone-1');
  assert.deepEqual(
    [(await held.registry()).workspace.held()?.name, (await empty.registry()).workspace.isEmpty()],
    ['Acme', true],
  );
});

test('#387 AC5: an address that leads to a workspace gives the one it has now, whichever was asked for', async () => {
  const served = await makeServed(new MemoryWorkspaces(makeKeptWorkspace()), 'workspace-1');
  const now = { id: 'workspace-1', name: 'Acme', address: 'acme' };
  assert.deepEqual([await served.at('old-acme'), await served.at('acme')], [now, now]);
});

test('AC6: a key is served from the workspace it is of, not the oldest, and an unknown one from none', async () => {
  const store = new MemoryWorkspaces(makeKeptWorkspace());
  store.beside.push({ ...makeKeptWorkspace({ name: 'Quillbrook' }), id: 'quill-1' });
  const keys = new Map([['digest-1', 'quill-1']]);
  const served = await makeServed(store, 'workspace-1', (digest) => Promise.resolve(keys.get(digest) ?? null));
  const [known, unknown] = [await served.forKey('digest-1'), await served.forKey('digest-2')];
  assert.deepEqual([known?.workspace.held()?.name, unknown], ['Quillbrook', null]);
});
