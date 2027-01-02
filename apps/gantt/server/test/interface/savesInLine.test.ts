// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save goes by the place its person holds when it is written, on the page and through an agent, for every kind of
 * change and at each wait on its way (`test/waitingSaves.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { everyWork } from '../everyWork.ts';
import { pageAnswer, toolAnswer, type Answered, type DanaServed, type Work } from '../oneRight.ts';
import { pageWorks } from '../standingWorks.ts';
import { makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { byAgent, onPage, outcomes, type Meanwhile, type Outcome } from '../waitingSaves.ts';

/** What the page answers one who is not in the workspace, nothing kept. */
const OUT: Outcome = [[403, 'You are not in this workspace'], false];

/** What an agent is answered once its person is not in the workspace, nothing kept. */
const LEFT: Outcome = [
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again',
  false,
];

/** Nadia takes Dana out of the workspace. */
const takenOut: Meanwhile = ({ setDana }) => setDana({ state: 'left' });

/** Nothing happens. */
const nothing: Meanwhile = () => undefined;

/** Time off that the workspace's owner asks for themselves. */
const OWN_DAYS: Work = {
  page: ['/api/time-off', { id: null, seen: 0, off: makeSentTimeOff(), change: makeTimeOffChange('timeOff.ask') }],
  tool: ['add_time_off', { person: 'dev-1', from: '2026-12-21' }],
};

/** What the page and an agent of Dana, the workspace's owner by then, are answered to it, and where all time off kept stands. */
async function ownDays(meanwhile: Meanwhile): Promise<readonly (readonly Outcome[])[]> {
  const asked = (door: (dana: DanaServed) => Promise<Answered>) => async (dana: DanaServed) => {
    await dana.setDana({ role: 'owner' });
    const answer = await door(dana);
    const kept = await dana.kept.timeOff.all();
    return `${String(answer)}: ${kept.map(({ state }) => state).join()}`;
  };
  return [
    await outcomes({ ask: asked((dana) => pageAnswer(dana, OWN_DAYS.page)) }, meanwhile),
    await outcomes({ ask: asked((dana) => toolAnswer(dana, OWN_DAYS)) }, meanwhile),
  ];
}

test.each(everyWork())(
  'AC1: %s by one taken out while it stood in line is refused, nothing kept',
  async (_name, work) => {
    const [page, agent] = [await onPage(work, takenOut), await byAgent(work, takenOut)];
    assert.deepEqual([page, agent], [[OUT], [LEFT]]);
  },
);

test.each(pageWorks())('AC1: %s sent by one taken out while it stood in line is refused', async (_name, work) => {
  assert.deepEqual(await onPage(work, takenOut), [OUT]);
});

test.each(everyWork())('AC4: %s that stood in line is kept when nothing changed meanwhile', async (_name, work) => {
  const [page, agent] = [await onPage(work, nothing), await byAgent(work, nothing)];
  assert.deepEqual([page, agent], [[['done', true]], [['done', true]]]);
});

test.each(pageWorks())(
  'AC4: %s that waited for the plan is kept when nothing changed meanwhile',
  async (_name, work) => {
    assert.deepEqual(await onPage(work, nothing), [['done', true]]);
  },
);

test('AC1: an owner’s own time off, by one who is the owner no more once it is written, is refused, none approved', async () => {
  const changed =
    'What you may do in this workspace changed since you opened it. Look at it again, then make your change.';
  assert.deepEqual(await ownDays(({ setDana }) => setDana({ role: 'member' })), [
    [[`403,${changed}: approved,asked`, false]],
    [[`${changed}: approved,asked`, false]],
  ]);
});

test('AC4: an owner’s own time off is approved as it is asked for when nothing changed meanwhile', async () => {
  const kept: Outcome = ['done: approved,asked,approved', true];
  assert.deepEqual(await ownDays(nothing), [[kept], [kept]]);
});
