// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent let into several workspaces (#770): every call names the one it means, one that names none does nothing and
 * is told where the agent may work, and every answer says which workspace it is of.
 *
 * @remarks
 * The agent works in Acme, where it may propose changes for Dana, and in Quillbrook, where it may only read, for Omar.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { openCopy } from '../copying.ts';
import { makeAgentReceipt } from '../factories.ts';
import { answerIn, listedIn, makePlaces, receiptsIn } from '../agentPlaces.ts';

/** Where the agent works, as an answer that did nothing tells it. */
const PLACES = 'acme ("Acme"), quillbrook ("Quillbrook")';

/** What an answer says it is of. */
const [OF_ACME, OF_QUILLBROOK] = [
  { workspace: { name: 'Acme', address: 'acme' } },
  { workspace: { name: 'Quillbrook', address: 'quillbrook' } },
];

test('AC3: a call that names no workspace does nothing and is told every one the agent works in', async () => {
  const places = await makePlaces();
  const before = await receiptsIn(places);
  const answer = await answerIn(places, 'record_receipt', makeAgentReceipt());
  const told = `This client works in several workspaces: name one in "workspace" by its address. Nothing was done. It works in ${PLACES}.`;
  assert.deepEqual([answer, await receiptsIn(places)], [{ isError: true, texts: [told] }, before]);
});

test('AC3: a call that names a workspace the agent is not in does nothing and says where a person adds one', async () => {
  const answer = await answerIn(await makePlaces(), 'read_people', { workspace: 'lumen' });
  const told =
    `This client does not work in the workspace "lumen". Nothing was done. It works in ${PLACES}. ` +
    'A person adds a workspace in Settings → Connections.';
  assert.deepEqual(answer, { isError: true, texts: [told] });
});

test('AC4: a receipt is recorded in the workspace named, in no other, and the answer says which', async () => {
  const places = await makePlaces();
  const [acme, quillbrook] = await receiptsIn(places);
  const { isError, texts } = await answerIn(places, 'record_receipt', { ...makeAgentReceipt(), workspace: 'ACME' });
  assert.deepEqual(
    [isError, JSON.parse(texts[1] ?? ''), await receiptsIn(places)],
    [false, OF_ACME, [(acme ?? 0) + 1, quillbrook]],
  );
});

test('AC2, AC4: what the agent may do is each workspace’s own, and a refusal says which workspace it is of', async () => {
  const places = await makePlaces();
  const { isError, texts } = await answerIn(places, 'record_receipt', {
    ...makeAgentReceipt(),
    workspace: 'quillbrook',
  });
  assert.deepEqual(
    [isError, texts[0]?.startsWith('This client may only read'), JSON.parse(texts[1] ?? '')],
    [true, true, OF_QUILLBROOK],
  );
});

test('AC3: an agent in one workspace names none, and may name it', async () => {
  const [, quillbrook] = await makePlaces();
  const [unnamed, named] = [
    await answerIn([quillbrook], 'read_people'),
    await answerIn([quillbrook], 'read_people', { workspace: 'quillbrook' }),
  ];
  assert.deepEqual([unnamed.isError, JSON.parse(unnamed.texts[1] ?? '')], [false, OF_QUILLBROOK]);
  assert.deepEqual(named, unnamed);
});

test('AC4: the agent is told every workspace it works in, what it may do there and for whom', async () => {
  const { isError, texts } = await answerIn(await makePlaces(), 'read_workspaces');
  assert.equal(isError, false);
  assert.deepEqual(
    texts.map((text): unknown => JSON.parse(text)),
    [
      {
        workspaces: [
          { name: 'Acme', address: 'acme', rights: 'propose', person: 'Dana' },
          { name: 'Quillbrook', address: 'quillbrook', rights: 'read', person: 'Omar' },
        ],
      },
    ],
  );
});

test('AC3: every tool but the list of workspaces takes the workspace it is meant for, and that list says so', async () => {
  const taking = await listedIn(await makePlaces());
  const told =
    'Every workspace the person let you into: its name, its address, which every other tool takes as «workspace», ' +
    'what you may do there (rights: read, or propose, which records changes too) and for whom (person; null: its owner).';
  assert.deepEqual(
    taking.filter(({ takesWorkspace }) => !takesWorkspace),
    [{ name: 'read_workspaces', description: told, takesWorkspace: false }],
  );
});

test('AC3, AC4: a tool that asks a person is meant for one workspace too', async () => {
  const places = await makePlaces();
  const [unnamed, named] = [
    await answerIn(places, 'delete_workspace'),
    await answerIn(places, 'delete_workspace', { workspace: 'acme' }),
  ];
  assert.deepEqual([unnamed.isError, unnamed.texts.length], [true, 1]);
  assert.deepEqual(
    [named.isError, named.texts[0], JSON.parse(named.texts[1] ?? '')],
    [true, "Only the workspace's owner may do this: connect with the workspace's agent key", OF_ACME],
  );
});

test('in a copy that holds no workspace any more an answer names none, and the list is empty', async () => {
  const { copy } = await openCopy();
  const [acme] = await makePlaces();
  const gone = { ...acme, services: { ...acme.services, workspace: copy } };
  const [rate, list] = [
    await answerIn([gone], 'read_rate', { date: '2026-12-01', currency: 'EUR' }),
    await answerIn([gone], 'read_workspaces'),
  ];
  assert.deepEqual([rate.texts.length, list.texts], [1, ['{"workspaces":[]}']]);
});

test('a workspace the copy holds no more is not among those a client is told it works in', async () => {
  const { copy } = await openCopy();
  const [acme, quillbrook] = await makePlaces();
  const gone = { ...acme, services: { ...acme.services, workspace: copy } };
  const told = 'This client works in several workspaces: name one in "workspace" by its address. Nothing was done.';
  assert.deepEqual(await answerIn([gone, quillbrook], 'read_people'), {
    isError: true,
    texts: [`${told} It works in quillbrook ("Quillbrook").`],
  });
});

test('AC6: a call of a client in several workspaces is counted in the one it names; a lone one’s by the entry alone', async () => {
  const counted: string[] = [];
  const [acme, quillbrook] = (await makePlaces()).map((place) => ({
    ...place,
    noteUse: () => {
      counted.push(place.services.workspace.held()?.address ?? '');
      return Promise.resolve();
    },
  }));
  assert.ok(acme && quillbrook);
  await answerIn([acme, quillbrook], 'read_people', { workspace: 'quillbrook' });
  await answerIn([acme, quillbrook], 'read_people');
  await answerIn([acme], 'read_people', { workspace: 'acme' });
  assert.deepEqual(counted, ['quillbrook']);
});
