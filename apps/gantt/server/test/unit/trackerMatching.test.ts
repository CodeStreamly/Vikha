// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person who entered a copy says which of the tracker's people they are: offered while nobody names them, kept
 * with history through the workspace, changed or undone, and the chart naming them as that person from then on.
 *
 * @remarks
 * The copy is in memory (`test/copying.ts`): its kept workspace pulls Trackly, whose people are the fixtures' team,
 * Dana (dev-1, with her email) and Pat (pm-1, with none). Its one person enters by name as its owner.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LostAnswerError } from '../../src/application/ports.ts';
import { TrackerMatchService } from '../../src/application/trackerMatch.ts';
import { awayAfter } from '../awayAfter.ts';
import { makeKeptWorkspace, openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { makeEntry } from '../naming.ts';

/** The tracker's people as the offer lists them. */
const PEOPLE = [
  { id: 'dev-1', name: 'Dana' },
  { id: 'pm-1', name: 'Pat' },
];

/** A match asked from the page: this tracker person, no comment, no words before the summary. */
function makeAsked(person: string | null): { person: string | null; comment: string; lead: string } {
  return { person, comment: '', lead: '' };
}

/** The copy entered by name, its matching, and the email its owner entered with. */
async function entered(memory: MemoryCopy): Promise<{ matching: TrackerMatchService; email: string }> {
  const { email } = await makeEntry(memory.copy).enter('Ola Berg');
  return { matching: new TrackerMatchService(memory.copy), email };
}

test('the person who entered, whom the team does not name, is offered the tracker people and asked', async () => {
  const { matching, email } = await entered(await openKeptCopy());
  assert.deepEqual(await matching.offer(email), { tracker: 'Trackly', people: PEOPLE, current: null, asks: true });
});

test('a match is kept with its history, and the chart names the person entered as that tracker person after', async () => {
  const memory = await openKeptCopy();
  const { matching, email } = await entered(memory);
  const offer = await matching.match(email, makeAsked('pm-1'));
  const viewer = await makeEntry(memory.copy).viewer('Ola Berg');
  assert.deepEqual(
    [offer, viewer?.member, memory.store.log],
    [
      { tracker: 'Trackly', people: PEOPLE, current: 'pm-1', asks: false },
      'pm-1',
      [{ by: email, comment: '', summary: 'Matched to Pat in Trackly' }],
    ],
  );
});

test('a match that was kept is told as maybe kept when the people could not be read to offer them again', async () => {
  const memory = await openKeptCopy();
  const { matching, email } = await entered(memory);
  awayAfter([memory.copy, 'edit'], [memory.copy, 'team']);
  await assert.rejects(matching.match(email, makeAsked('pm-1')), LostAnswerError);
  assert.deepEqual(memory.copy.held()?.settings.matches, { [email]: 'pm-1' });
});

test('a match changed and then undone is logged each time, and undone it is asked no more', async () => {
  const memory = await openKeptCopy();
  const { matching, email } = await entered(memory);
  await matching.match(email, makeAsked('pm-1'));
  await matching.match(email, makeAsked('dev-1'));
  const undone = await matching.match(email, { person: null, comment: 'Not me', lead: '' });
  assert.deepEqual(
    [undone, memory.store.log.map(({ summary }) => summary), memory.store.log[2]?.comment],
    [
      { tracker: 'Trackly', people: PEOPLE, current: null, asks: false },
      ['Matched to Pat in Trackly', 'Matched to Dana in Trackly', 'Not matched to anyone in Trackly'],
      'Not me',
    ],
  );
});

test("an agent matches the copy's owner when it names nobody, its words before the summary", async () => {
  const memory = await openKeptCopy();
  const { matching, email } = await entered(memory);
  await matching.match(null, { person: 'pm-1', comment: 'Asked to', lead: 'Agent: ' });
  assert.deepEqual(
    [await matching.offer(null), memory.store.log],
    [
      { tracker: 'Trackly', people: PEOPLE, current: 'pm-1', asks: false },
      [{ by: email, comment: 'Asked to', summary: 'Agent: Matched to Pat in Trackly' }],
    ],
  );
});

test('a person the team names by their email is offered that person and not asked', async () => {
  const memory = await openKeptCopy();
  await memory.copy.enter(makeEmail());
  const matching = new TrackerMatchService(memory.copy);
  assert.deepEqual(await matching.offer(makeEmail()), {
    tracker: 'Trackly',
    people: PEOPLE,
    current: 'dev-1',
    asks: false,
  });
});

test('a copy that pulls no tracker offers nothing and refuses a match, and keeps nothing', async () => {
  const settings = makeWorkspaceSettings({ tracker: { ...makeWorkspaceSettings().tracker, site: '' } });
  const memory = await openKeptCopy({ settings: { ...makeKeptWorkspace().settings, ...settings } });
  const { matching, email } = await entered(memory);
  const offer = await matching.offer(email);
  await assert.rejects(matching.match(email, makeAsked('pm-1')), {
    name: 'RefusedError',
    message: 'No tracker is connected, so there is nobody to match',
  });
  assert.deepEqual([offer, memory.store.log], [null, []]);
});

test('a match to someone the tracker does not bring, or by someone but the owner, is refused', async () => {
  const memory = await openKeptCopy();
  const { matching, email } = await entered(memory);
  await assert.rejects(matching.match(email, makeAsked('dev-9')), {
    name: 'RefusedError',
    message: "dev-9 is not among the tracker's people",
  });
  await assert.rejects(matching.match(makeEmail('omar'), makeAsked('pm-1')), {
    name: 'NotOwnerError',
    message: "Only the copy's owner, who entered it by name, says who they are in the tracker",
  });
  assert.deepEqual(memory.store.log, []);
});

test('an empty copy, and one nobody entered yet, offer nothing to the owner and refuse their match', async () => {
  const [empty, kept] = [new TrackerMatchService((await openCopy()).copy), (await openKeptCopy()).copy];
  const unowned = new TrackerMatchService(kept);
  await assert.rejects(empty.match(null, makeAsked('pm-1')), { message: 'This copy holds no workspace' });
  await assert.rejects(unowned.match(null, makeAsked('pm-1')), { message: 'Nobody has entered this copy yet' });
  assert.deepEqual([await empty.offer(null), await unowned.offer(null)], [null, null]);
});
