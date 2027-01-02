// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The stream of changes over HTTP: what each person is told and what they are not, by their access; a connection that
 * comes back; the beat, the end of the stream's life and what ends it early.
 *
 * @remarks
 * Called without a socket, as the router answers. Dana is signed in; the feed is told by hand, as the database tells it.
 * Another connection's first mark, read after the feed was told, shows that the first follower had its turn to be told.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { afterEach, test, vi } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import type { Services } from '../../src/interface/services.ts';
import { CountingSecrets } from '../access.ts';
import { EventReader, followedOver, halves, type MemoryFeed } from '../changing.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { danaKeptIn } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { MemoryIdentities } from '../signingIn.ts';
import { makeFee } from '../support.ts';
import type { Access } from '../setAreas.ts';
import { BY_ITSELF } from '../../src/application/author.ts';

afterEach(() => {
  vi.useRealTimers();
});

/** Dana's member row in the workspace: her role, what was changed by hand, whether she is in. */
type Row = Partial<Pick<WorkspaceMember, 'role' | 'access' | 'state'>>;

/** The app with Dana in it, and what a test reaches into: the feed, the services, the reports, her rights. */
interface Followed {
  readonly connect: (held?: string, method?: string) => Promise<Response>;
  readonly over: Services;
  readonly feed: MemoryFeed;
  readonly reports: KeptReports;
  readonly setDana: (row: Row) => Promise<void>;
}

/** The app with Dana in this row of the workspace, whose owner is Nadia. */
async function makeFollowed(row: Row): Promise<Followed> {
  const [members, reports] = [new MemoryMembers(), new KeptReports()];
  const setDana = danaKeptIn(members);
  await setDana(row);
  const over = await services(folder(), reports);
  const { changes, feed } = followedOver(over);
  const { plan, costs, settings } = over;
  const swapped = { plan, costs, settings, changes, reporter: reports };
  const { app } = await makeSignedInApp(makeEmail('nadia'), members, { swapped });
  const connect = async (held?: string, method = 'GET'): Promise<Response> => {
    const headers = { Host: '127.0.0.1', Cookie: 'vikha_access=access-1' };
    const resumed = held === undefined ? {} : { 'Last-Event-ID': held };
    return app.fetch(new Request('http://127.0.0.1/api/changes', { method, headers: { ...headers, ...resumed } }));
  };
  return { connect, over, feed, reports, setDana };
}

/** Book a referral fee, of no project unless given, and tell the workspace. */
async function bookFee({ over, feed }: Followed, project: string | null = null): Promise<void> {
  const change = { action: 'cost.add', by: 'dev-1', comment: 'bank', summary: 'Added' } as const;
  await over.costs.save({ ...makeFee(), project }, change, BY_ITSELF);
  feed.tell('workspace-1');
}

/** Save the shared settings with this motto and tell the workspace. */
async function saveMotto({ over, feed }: Followed, motto: string): Promise<void> {
  const seen = (await over.settings.read())?.version ?? null;
  await over.settings.keep(JSON.stringify({ motto }), seen);
  feed.tell('workspace-1');
}

/** The first event of a new connection: where Dana stands now. */
async function standing({ connect }: Followed): Promise<Readonly<Record<string, string>> | null> {
  const events = new EventReader(await connect());
  const first = await events.next();
  await events.leave();
  return first;
}

/** The rights of finance over these projects. */
function makeFinance(projects: Access['projects'] = 'all'): Row {
  return { role: 'finance', access: { projects } };
}

test('a first connection is told now with the mark as the id and the data, two digests, never cached', async () => {
  const followed = await makeFollowed(makeFinance());
  const answer = await followed.connect();
  const events = new EventReader(answer);
  const first = await events.next();
  await events.leave();
  const id = first?.['id'] ?? '';
  assert.deepEqual(first, { event: 'now', data: id, id });
  assert.match(id, /^[0-9a-f]{64}\.[0-9a-f]{64}$/u);
  assert.deepEqual(
    [answer.status, answer.headers.get('Content-Type'), answer.headers.get('Cache-Control')],
    [200, 'text/event-stream', 'no-store'],
  );
  assert.match(answer.headers.get('X-Request-Id') ?? '', /^[0-9a-f]{32}$/u);
});

test('the browser is asked at once to connect again a second after a stream ends', async () => {
  const answer = await (await makeFollowed(makeFinance())).connect();
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = answer.body?.getReader();
  const first = await reader?.read();
  await reader?.cancel();
  assert.equal(new TextDecoder().decode(first?.value), 'retry: 1000\n\n');
});

test('AC1: a procurement booked is told to one who sees the money: another mark of what they see, the same access', async () => {
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  const before = halves(await events.next());
  await bookFee(followed);
  const told = await events.next();
  await events.leave();
  assert.deepEqual(
    [told?.['event'], halves(told)[0] === before[0], halves(told)[1] === before[1]],
    ['changed', true, false],
  );
});

test('AC2: a procurement booked tells one without the money nothing; the next thing they hear is a setting', async () => {
  const followed = await makeFollowed({ role: 'member' });
  const events = new EventReader(await followed.connect());
  const first = await events.next();
  await bookFee(followed);
  const after = await standing(followed);
  await saveMotto(followed, 'Ship it');
  const [next, now] = [await events.next(), await standing(followed)];
  await events.leave();
  assert.deepEqual([after?.['id'], next?.['id']], [first?.['id'], now?.['id']]);
  assert.notEqual(next?.['id'], first?.['id']);
});

test('AC2: a procurement of a project not theirs tells one who sees the money of other projects nothing', async () => {
  const followed = await makeFollowed(makeFinance(['elsewhere']));
  const project = (await followed.over.plan.last()).plan.projects[0]?.id ?? '';
  const before = await standing(followed);
  await bookFee(followed, project);
  const after = await standing(followed);
  await followed.setDana(makeFinance([project]));
  const reached = await standing(followed);
  await bookFee(followed, project);
  const told = await standing(followed);
  assert.deepEqual([after?.['id'] === before?.['id'], told?.['id'] === reached?.['id']], [true, false]);
});

test('AC3: a change told in another workspace is not heard here', async () => {
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  await events.next();
  const { over, feed } = followed;
  await over.settings.keep('{"motto": "One"}', null);
  feed.tell('workspace-2');
  const one = await standing(followed);
  await saveMotto(followed, 'Two');
  const heard = await events.next();
  await events.leave();
  assert.notEqual(heard?.['id'], one?.['id']);
});

test('AC4: rights changed are told as another access; one who leaves is told gone, and the stream ends', async () => {
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  const before = halves(await events.next());
  await followed.setDana({ role: 'member' });
  followed.feed.tell('workspace-1');
  const narrowed = await events.next();
  await followed.setDana({ role: 'member', state: 'left' });
  followed.feed.tell('workspace-1');
  const gone = await events.next();
  assert.deepEqual([narrowed?.['event'], halves(narrowed)[0] === before[0]], ['changed', false]);
  assert.deepEqual([gone, await events.next(), followed.feed.followers], [{ event: 'gone', data: 'gone' }, null, 0]);
});

test('AC4: one invited anew, who is not in yet, is told gone', async () => {
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  await events.next();
  await followed.setDana({ role: 'finance', state: 'invited' });
  followed.feed.tell('workspace-1');
  assert.deepEqual([await events.next(), (await followed.connect()).status], [{ event: 'gone', data: 'gone' }, 403]);
});

test('AC5: a connection that comes back is told changed at once when its mark is not the one now', async () => {
  const followed = await makeFollowed(makeFinance());
  const held = (await standing(followed))?.['id'] ?? '';
  await saveMotto(followed, 'Ship it');
  const events = new EventReader(await followed.connect(held));
  const told = await events.next();
  await events.leave();
  const id = (await standing(followed))?.['id'] ?? '';
  assert.deepEqual(told, { event: 'changed', data: id, id });
  assert.notEqual(id, held);
});

test('AC5: a connection that comes back with the mark of now is told nothing but the beat, and ends at four minutes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const followed = await makeFollowed(makeFinance());
  const held = (await standing(followed))?.['id'] ?? '';
  const events = new EventReader(await followed.connect(held));
  const beatsHeard: number[] = [];
  const first = events.next().then((event) => (beatsHeard.push(1), event));
  await vi.advanceTimersByTimeAsync(24_999);
  const early = beatsHeard.length;
  await vi.advanceTimersByTimeAsync(1);
  const beat = await first;
  const beats: unknown[] = [];
  for (let n = 0; n < 8; n += 1) {
    const next = events.next();
    await vi.advanceTimersByTimeAsync(25_000);
    beats.push(await next);
  }
  await vi.advanceTimersByTimeAsync(14_999);
  const followers = [followed.feed.followers];
  const last = events.next();
  await vi.advanceTimersByTimeAsync(1);
  followers.push(followed.feed.followers);
  assert.deepEqual([beat, early, beats.length], [{ event: 'beat', data: 'beat' }, 0, 8]);
  assert.deepEqual([await last, followers, vi.getTimerCount()], [null, [1, 0], 0]);
});

test('a tab that closes is followed no more, and leaves no timer behind', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  await events.next();
  const open = [followed.feed.followers, vi.getTimerCount()];
  await events.leave();
  await vi.waitFor(() => {
    assert.deepEqual([followed.feed.followers, vi.getTimerCount()], [0, 0]);
  });
  assert.deepEqual([open, followed.reports.reports], [[1, 2], []]);
});

test('AC1: a HEAD of the stream is answered with no body, and a second later nobody follows and no timer runs', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const followed = await makeFollowed(makeFinance());
  const answer = await followed.connect(undefined, 'HEAD');
  await vi.advanceTimersByTimeAsync(1000);
  assert.deepEqual([answer.body, followed.feed.followers, vi.getTimerCount()], [null, 0, 0]);
});

test('the streams end when the server is about to close', async () => {
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  await events.next();
  followed.feed.end();
  assert.deepEqual([await events.next(), followed.feed.followers], [null, 0]);
});

test('a mark that cannot be read is reported and ends the stream, telling the page nothing of it', async () => {
  const followed = await makeFollowed(makeFinance());
  const events = new EventReader(await followed.connect());
  await events.next();
  const down = new Error('the database is down');
  vi.spyOn(followed.over.settings, 'read').mockRejectedValueOnce(down);
  followed.feed.tell('workspace-1');
  const over = await events.next();
  const [report] = followed.reports.reports;
  assert.deepEqual([over, report?.[0], report?.[1]['source']], [null, down, 'changes']);
  assert.match(report?.[1]['request_id'] ?? '', /^[0-9a-f]{32}$/u);
});

test('a copy where nobody signs in follows as its owner; one with sign-in asks for it first', async () => {
  const root = folder();
  const open = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  const { app } = await makeSignedInApp(makeEmail());
  const asked = (): Request => new Request('http://127.0.0.1/api/changes', { headers: { Host: '127.0.0.1' } });
  const events = new EventReader(await open.fetch(asked()));
  const first = await events.next();
  await events.leave();
  assert.deepEqual([first?.['event'], (await app.fetch(asked())).status], ['now', 401]);
});

test('a stream opened before sign-in was set up is told that it is over once it is', async () => {
  const [root, over] = [folder(), await services(folder(), new KeptReports())];
  const { changes, feed } = followedOver(over);
  const served = { ...over, changes };
  const app = makeApp(served, { static: root, hosts: new Set() });
  const events = new EventReader(
    await app.fetch(new Request('http://127.0.0.1/api/changes', { headers: { Host: '127.0.0.1' } })),
  );
  await events.next();
  const { door } = await openKeptCopy();
  Object.assign(served, { signIn: new SignInService(new MemoryIdentities(), new CountingSecrets(), door) });
  feed.tell('workspace-1');
  assert.deepEqual([await events.next(), await events.next()], [{ event: 'gone', data: 'gone' }, null]);
});
