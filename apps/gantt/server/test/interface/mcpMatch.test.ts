// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent says who the copy's owner is among the tracker's people, as the page's «Which of these is you?» does:
 * kept with history by `Agent`, read back, and refused for someone the tracker does not bring.
 *
 * @remarks
 * The agent holds the workspace's key, the owner's. The copy's workspace is in memory (`test/copying.ts`): it pulls
 * Trackly, whose people are Dana (dev-1) and Pat (pm-1); its owner entered by name.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { TrackerMatchService } from '../../src/application/trackerMatch.ts';
import { app, CALLED, result, tool, type Fetch } from '../agent.ts';
import { openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEntry } from '../naming.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';

/** The tracker's people as the offer lists them. */
const PEOPLE = [
  { id: 'dev-1', name: 'Dana' },
  { id: 'pm-1', name: 'Pat' },
];

/** The agent's way into a copy whose owner entered by name, and that copy. */
async function entered(): Promise<[Fetch, MemoryCopy]> {
  const memory = await openKeptCopy();
  const entry = makeEntry(memory.copy);
  await entry.enter('Ola Berg');
  const fetch = await app(undefined, { workspace: memory.copy, entry, match: new TrackerMatchService(memory.copy) });
  return [fetch, memory];
}

test("an agent's match is kept as the agent's, read back, and names the owner on the chart as that person", async () => {
  const [fetch, memory] = await entered();
  const matched = await tool(fetch, 'match_tracker_person', { person: 'pm-1', comment: 'Ola asked' });
  const read = await tool(fetch, 'read_tracker_match');
  const viewer = await makeEntry(memory.copy).viewer('Ola Berg');
  const offer = { tracker: 'Trackly', people: PEOPLE, current: 'pm-1', asks: false };
  assert.deepEqual(
    [JSON.parse(matched), JSON.parse(read), viewer?.member, memory.store.log],
    [
      offer,
      offer,
      'pm-1',
      [{ by: nameEmail('Ola Berg'), comment: 'Ola asked', summary: 'Agent: Matched to Pat in Trackly' }],
    ],
  );
});

test('an agent reads that nobody is matched yet, and is refused someone the tracker does not bring', async () => {
  const [fetch, memory] = await entered();
  const before = await tool(fetch, 'read_tracker_match');
  const refused = CALLED.extend({ isError: z.boolean() }).parse(
    await result(fetch, 'tools/call', { name: 'match_tracker_person', arguments: { person: 'dev-9' } }),
  );
  assert.deepEqual(
    [JSON.parse(before), refused.isError, refused.content, memory.store.log],
    [
      { tracker: 'Trackly', people: PEOPLE, current: null, asks: true },
      true,
      [{ type: 'text', text: "dev-9 is not among the tracker's people" }],
      [],
    ],
  );
});
