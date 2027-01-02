// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The link to a file where a client works in two workspaces, each at an address of its own: it gives the workspace it
 * was asked in, at the address it was asked at, and nothing at another workspace's.
 *
 * @remarks
 * Ola's client is let into Acme and Quillbrook (`test/lettingIn.ts`), and what it is given is opened with the link alone.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CALLED } from '../agent.ts';
import { askedAt, readCall } from '../authorizing.ts';
import { ACME, HOME, QUILLBROOK } from '../hostBrowser.ts';
import { IN_ACME, IN_QUILLBROOK, lettingIn, type LettingIn } from '../lettingIn.ts';
import { keptCopies, linkIn, openedBy, type CopiesKept } from '../savingCopies.ts';
import { z } from 'zod';

/** The client let into these workspaces, both unless given, at this address, and the links it is given. */
async function letIn(
  places = [IN_ACME, IN_QUILLBROOK],
  origin = HOME,
): Promise<{ readonly client: LettingIn; readonly kept: CopiesKept }> {
  const kept = keptCopies();
  const client = await lettingIn({}, kept.swapped);
  await client.allow(places, origin);
  await client.exchange('secret-1', origin);
  return { client, kept };
}

/** The link to a copy of this workspace, asked for at this address. */
async function linkAt(client: LettingIn, origin: string, workspace: string): Promise<string> {
  const params = { name: 'save_copy', arguments: { of: 'workspace', workspace } };
  const answer = await askedAt(client, { origin, token: 'secret-2' }, { method: 'tools/call', params });
  const [, called] = await readCall(answer);
  const text = z.object({ result: CALLED }).parse(called).result.content[0]?.text ?? '';
  return linkIn([false, JSON.parse(text)]);
}

test('AC2: asked for in the second workspace, the link gives that one, by the grant of that one', async () => {
  const { client, kept } = await letIn();
  const link = await linkAt(client, HOME, 'quillbrook');
  const asked = [...kept.links.links.values()].map(({ workspace, grant }) => [workspace, grant]);
  const answer = await openedBy(client.fetch, link);
  const file = z.object({ workspace: z.object({ name: z.string() }) }).parse(await answer.json());
  assert.deepEqual([new URL(link).origin, asked], [HOME, [['quill-1', 'client-2-quill-1']]]);
  assert.deepEqual([answer.status, file.workspace.name], [200, 'Quillbrook']);
  assert.deepEqual(
    kept.links.lines.map(({ workspace }) => workspace),
    ['quill-1'],
  );
});

test('AC3: once the client is disconnected from that workspace alone, its link gives nothing', async () => {
  const { client } = await letIn();
  const link = await linkAt(client, HOME, 'quillbrook');
  await client.store.revokeGrant('client-2-quill-1');
  assert.equal((await openedBy(client.fetch, link)).status, 404);
});

test('AC3: a link asked for at a workspace’s address opens there and nowhere at another’s', async () => {
  const { client } = await letIn([IN_ACME], ACME);
  const [there, other] = [await linkAt(client, ACME, 'acme'), await linkAt(client, ACME, 'acme')];
  const answers = [await openedBy(client.fetch, there), await openedBy(client.fetch, other.replace(ACME, QUILLBROOK))];
  assert.deepEqual(
    [there.startsWith(`${ACME}/mcp/copy?key=`), answers.map(({ status }) => status)],
    [true, [200, 404]],
  );
});
