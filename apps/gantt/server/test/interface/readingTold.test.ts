// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When the tasks were last read, told to an open page by the beat of its stream: a pull that brought nothing new wakes no
 * page, and one that does not take the moment from the beat is told of each pull as a change.
 *
 * @remarks
 * Called without a socket, as the router answers, on a clock the test moves. Dana is signed in; the plan is the use
 * case's own over a tracker read by hand.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test, vi } from 'vitest';
import { z } from 'zod';
import { EventReader, followedOver, MemoryFeed, movesStreamTimers } from '../changing.ts';
import { makeEmail } from '../factories.ts';
import { danaKeptIn } from '../grantPeople.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { FakeTracker, planRead } from '../readTracker.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';
import { makeSignedInApp, sendingAsDana } from '../signedIn.ts';
import { sourcedTasks } from '../support.ts';

/** How often the stream shows it is alive, in milliseconds. */
const BEAT = 25_000;

/** How many turns of the event loop an event that is on its way is waited for. */
const TURNS = 100;

/** The address of a page that takes the moment from the beat, and of one that does not. */
const [TOLD, UNTOLD] = ['/api/changes?readAt=beat', '/api/changes'];

/** What a page that takes the moment from the beat is told as its stream opens, the plan read at 14:05. */
const OPENED = ['now', 'beat: 2026-12-03T14:05'];

/** What of a plan's answer is asked here. */
const READ = z.object({ plan: z.object({ asOf: z.string() }) });

movesStreamTimers();

/** A stream listened to: each event it told, by its name, with what it carries when that is no mark. */
class Heard {
  readonly told: string[] = [];
  /** The mark told last. */
  mark = '';
  readonly #events: EventReader;

  /** Listen to this answer until it ends. */
  constructor(answer: Response) {
    this.#events = new EventReader(answer);
    void this.#listen();
  }

  /** What was told once this many events were, or once nothing more comes without the clock moving on. */
  async after(count: number): Promise<string[]> {
    for (let turn = 0; turn < TURNS && this.told.length < count; turn += 1) await new Promise(setImmediate);
    return [...this.told];
  }

  /** Leave the stream, as a closed tab does. */
  leave(): Promise<void> {
    return this.#events.leave();
  }

  async #listen(): Promise<void> {
    for (let event = await this.#events.next(); event !== null; event = await this.#events.next()) {
      const { event: name = '', id, data = '' } = event;
      this.mark = id ?? this.mark;
      this.told.push(id === undefined ? `${name}: ${data}` : name);
    }
    this.told.push('the end');
  }
}

/** Dana's member row: her role, what was set by hand, whether she is in. */
type Row = Partial<Pick<WorkspaceMember, 'role' | 'access' | 'state'>>;

/** The app with Dana in this row over this tracker, its plan pulled once. */
async function makeRead(tracker = new FakeTracker(), row: Row = { role: 'member' }) {
  const [members, feed] = [new MemoryMembers(), new MemoryFeed()];
  const setDana = danaKeptIn(members);
  await setDana(row);
  const over = { ...(await services(folder(), new KeptReports())), plan: planRead(tracker, feed) };
  const { changes } = followedOver(over, feed);
  const made = await makeSignedInApp(makeEmail('nadia'), members, { swapped: { plan: over.plan, changes } });
  const connect = async (path: string, held?: string): Promise<Heard> => {
    const headers = { Host: '127.0.0.1', Cookie: 'vikha_access=access-1' };
    const resumed = held === undefined ? {} : { 'Last-Event-ID': held };
    return new Heard(
      await made.app.fetch(new Request(`http://127.0.0.1${path}`, { headers: { ...headers, ...resumed } })),
    );
  };
  const pullAt = async (minute: string): Promise<void> => {
    tracker.minute = minute;
    await over.plan.refresh();
  };
  await pullAt('2026-12-03T14:05');
  return { connect, pullAt, feed, setDana, send: sendingAsDana(made) };
}

/** Move the clock on to right before the next beat of a stream that began at this moment, then to it: what was told by each. */
async function overBeat(heard: Heard, count: number): Promise<[before: string[], after: string[]]> {
  await vi.advanceTimersByTimeAsync(BEAT - 1);
  const before = await heard.after(count);
  await vi.advanceTimersByTimeAsync(1);
  return [before, await heard.after(count)];
}

test('a pull that brought nothing new tells no change, and its moment goes with the next beat', async () => {
  const { connect, pullAt } = await makeRead();
  const heard = await connect(TOLD);
  const opened = await heard.after(2);
  await pullAt('2026-12-04T09:10');
  const [early, told] = await overBeat(heard, 3);
  await heard.leave();
  assert.deepEqual([opened, early], [OPENED, OPENED]);
  assert.deepEqual(told, [...OPENED, 'beat: 2026-12-04T09:10']);
});

test('a pull that brought other tasks, and one that failed, are changes for a page told by the beat too', async () => {
  const tracker = new FakeTracker();
  const { connect, pullAt } = await makeRead(tracker);
  const heard = await connect(TOLD);
  await heard.after(2);
  tracker.found = sourcedTasks().slice(1);
  await pullAt('2026-12-03T14:20');
  await heard.after(3);
  tracker.failure = 'silent';
  await pullAt('2026-12-03T14:35');
  const told = await heard.after(4);
  await heard.leave();
  assert.deepEqual(told, [...OPENED, 'changed', 'changed']);
});

test('a page that does not take the moment from the beat is told each pull as a change, and its beat carries nothing', async () => {
  const { connect, pullAt } = await makeRead();
  const heard = await connect(UNTOLD);
  const [early, told] = await overBeat(heard, 2);
  await pullAt('2026-12-03T14:20');
  const pulled = await heard.after(3);
  await heard.leave();
  assert.deepEqual([early, told, pulled], [['now'], ['now', 'beat: beat'], ['now', 'beat: beat', 'changed']]);
});

test('a stream that was cut and comes back with the mark of now is told the moment at once, and no change', async () => {
  const { connect, pullAt } = await makeRead();
  const before = await connect(TOLD);
  await before.after(1);
  await before.leave();
  await pullAt('2026-12-03T19:35');
  const heard = await connect(TOLD, before.mark);
  const told = await heard.after(1);
  await heard.leave();
  assert.deepEqual(told, ['beat: 2026-12-03T19:35']);
});

test('where no tracker is read the beat carries nothing, and none comes before its time', async () => {
  const none = Object.assign(new FakeTracker(), { pullState: () => Promise.resolve(null) });
  const { connect } = await makeRead(none);
  const heard = await connect(TOLD);
  const [early, told] = await overBeat(heard, 2);
  await heard.leave();
  assert.deepEqual([early, told], [['now'], ['now', 'beat: beat']]);
});

for (const role of ['owner', 'manager', 'member', 'finance', 'client'] as const) {
  test(`one whose role is ${role} is told by the beat the moment their own plan tells, and no other`, async () => {
    const { connect, send } = await makeRead(new FakeTracker(), { role, access: ROLE_TEMPLATES[role] });
    const [, plan] = await send('/api/plan');
    const heard = await connect(TOLD);
    const told = await heard.after(2);
    await heard.leave();
    assert.deepEqual([READ.parse(plan).plan.asOf, told], ['2026-12-03T14:05', OPENED]);
  });
}

test('one who is not in the workspace is sent no plan, and no stream to be told a moment by', async () => {
  const { send } = await makeRead(new FakeTracker(), { role: 'member', state: 'left' });
  const refused = [403, { error: 'You are not in this workspace' }];
  assert.deepEqual([await send('/api/plan'), await send(TOLD)], [refused, refused]);
});

test('one who leaves the workspace is told so, and no moment of a pull after it', async () => {
  const { connect, pullAt, feed, setDana } = await makeRead();
  const heard = await connect(TOLD);
  await heard.after(2);
  await setDana({ role: 'member', state: 'left' });
  await pullAt('2026-12-03T14:20');
  await heard.after(4);
  await vi.advanceTimersByTimeAsync(BEAT);
  assert.deepEqual([await heard.after(4), feed.followers], [[...OPENED, 'gone: gone', 'the end'], 0]);
});
