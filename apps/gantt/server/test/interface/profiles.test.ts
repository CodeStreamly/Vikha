// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's own name and photo over HTTP (#393, #434): kept only for the person themselves, a wrong picture refused
 * with the reason, a photo given only to one who sees the person.
 *
 * @remarks
 * Dana (`dev-1`) signs in (`test/grantPeople.ts`), Nadia owning the copy; Pat is `pm-1`.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { PICTURE_TYPES } from '../../src/domain/profile.ts';
import { read, toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, danasClientOver, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { dataAddress, makePicture, makeProfile, MemoryProfiles, profilesOver } from '../profiles.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp } from '../signedIn.ts';

/** Dana's client over a plan of Dana and Pat, Dana kept as given, over this store. */
function known(
  store = new MemoryProfiles(),
  dana: Partial<WorkspaceMember> = { role: 'manager', access: { projects: 'all' } },
): Promise<DanasClient> {
  const plan = makeEmptyPlan(makePeopleAway(['dev-1', 'pm-1']));
  const profiles = profilesOver(store, { [makeEmail('pat')]: 'pm-1' });
  return danasClientOver(() => Promise.resolve({ plan, notes: [] }), dana, { profiles });
}

/** The request that changes a profile as this body says. */
function put(body: unknown): Request {
  const text = JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': String(text.length) };
  return toCopy('/api/profile', { method: 'PUT', headers, body: text });
}

/** What Dana is answered to this change. */
async function sent(client: DanasClient, body: unknown): Promise<[number, unknown]> {
  return read(await client.fetch(fromDana(put(body))));
}

/** The photo asked for as Dana: the status, what a browser is told of it, and its bytes. */
async function photo(client: DanasClient, path: string): Promise<unknown[]> {
  const answer = await client.fetch(fromDana(toCopy(`/api/people/${path}`)));
  const told = ['Content-Type', 'Cache-Control', 'X-Content-Type-Options'].map((name) => answer.headers.get(name));
  return [answer.status, ...told, Buffer.from(await answer.arrayBuffer())];
}

test('AC4: the person themselves changes their name, its spaces cut', async () => {
  const store = new MemoryProfiles();
  const answer = await sent(await known(store), { person: 'dev-1', name: '  Dana Rivers ' });
  assert.deepEqual([answer, store.kept.get(makeEmail())?.profile.name], [[200, { kept: true }], 'Dana Rivers']);
});

test('AC1: who just joined gives their name and photo at once, on the plan or not yet', async () => {
  const [store, picture] = [new MemoryProfiles(), dataAddress(makePicture('a'))];
  const answer = await sent(await known(store), { person: 'dev-1', name: 'Dana Rivers', picture });
  assert.deepEqual(
    [answer, await store.all()],
    [[200, { kept: true }], [makeProfile({ name: 'Dana Rivers', picture: { version: 'a' } })]],
  );
});

test('AC5: another person is refused, and the refusal changes nothing', async () => {
  const store = new MemoryProfiles();
  const client = await known(store);
  const refused = [403, { error: 'Only the person themselves changes their name and photo' }];
  const answers = [
    await sent(client, { person: 'pm-1', name: 'Pat' }),
    await sent(client, { person: 'pm-1', picture: null }),
    await sent(client, { person: null, name: 'Nobody' }),
  ];
  assert.deepEqual([answers, store.kept.size], [[refused, refused, refused], 0]);
});

test('AC5: the owner of the workspace is refused another’s photo too', async () => {
  const store = new MemoryProfiles();
  const { plan } = await services(folder(), new KeptReports());
  const client = await danasClient('propose', { owner: makeEmail(), swapped: { plan, profiles: profilesOver(store) } });
  const [status] = await sent(client, { person: 'pm-1', picture: dataAddress(makePicture()) });
  assert.deepEqual([status, store.kept.size], [403, 0]);
});

test('the account’s photo is kept for teammates once the person opens the workspace, and only their own', async () => {
  const store = new MemoryProfiles();
  const picture = 'https://photos.example/dana.png';
  const swapped = { profiles: profilesOver(store) };
  const client = await danasClient('propose', { dana: { role: 'manager' }, signedIn: { picture }, swapped });
  const before = store.kept.size;
  await client.fetch(fromDana(toCopy('/api/session')));
  assert.deepEqual([before, await store.all()], [0, [makeProfile({ account: picture })]]);
});

test('on a copy without sign-in one who entered by no name is told to enter first, and nothing is kept', async () => {
  const store = new MemoryProfiles();
  const swapped = { signIn: null, profiles: profilesOver(store) };
  const { app } = await makeSignedInApp(makeEmail(), undefined, { swapped });
  const answer = await app.fetch(put({ person: 'dev-1', name: 'Dana Rivers' }));
  assert.deepEqual([await read(answer), store.kept.size], [[401, { error: 'Enter first' }], 0]);
});

test('nobody signed in changes nothing', async () => {
  const client = await known();
  const [status] = await read(await client.fetch(put({ person: 'dev-1', name: 'Dana' })));
  assert.equal(status, 401);
});

test('AC1: each type of photo is kept and given back as it was, for a browser to keep by its version', async () => {
  const client = await known();
  const pictures = PICTURE_TYPES.map((type) => makePicture('a', type));
  const given: unknown[] = [];
  for (const picture of pictures) {
    await sent(client, { person: 'dev-1', picture: dataAddress(picture) });
    given.push(await photo(client, 'dev-1/picture?v=a'));
  }
  const told = ['private, max-age=31536000, immutable', 'nosniff'];
  assert.deepEqual(
    given,
    pictures.map(({ type, bytes }) => [200, type, ...told, bytes]),
  );
});

test('a photo asked for with no version is given to be asked for again, and one replaced is not found', async () => {
  const client = await known();
  await sent(client, { person: 'dev-1', picture: dataAddress(makePicture('a')) });
  await sent(client, { person: 'dev-1', picture: dataAddress(makePicture('b')) });
  const [now, before] = [await photo(client, 'dev-1/picture'), await photo(client, 'dev-1/picture?v=a')];
  assert.deepEqual([now[0], now[2], before[0]], [200, 'no-store', 404]);
});

test('AC6: a photo taken away, or left to the account again, is no longer given', async () => {
  const client = await known();
  const statuses: unknown[] = [];
  for (const picture of [null, 'account']) {
    await sent(client, { person: 'dev-1', picture: dataAddress(makePicture()) });
    await sent(client, { person: 'dev-1', picture });
    statuses.push((await photo(client, 'dev-1/picture'))[0]);
  }
  assert.deepEqual(statuses, [404, 404]);
});

test('a photo that is not there is answered as not found, in words', async () => {
  const client = await known();
  const answer = await client.fetch(fromDana(toCopy('/api/people/dev-1/picture')));
  assert.deepEqual(await read(answer), [404, { error: 'Not Found' }]);
});

test('AC3: a picture of exactly 1 MB is taken, one byte more is not', async () => {
  const [client, { bytes }] = [await known(), makePicture()];
  const sized = (size: number): string =>
    dataAddress({ ...makePicture(), bytes: Buffer.concat([bytes, Buffer.alloc(size - bytes.length)]) });
  const statuses = [
    (await sent(client, { person: 'dev-1', picture: sized(1_048_576) }))[0],
    (await sent(client, { person: 'dev-1', picture: sized(1_048_577) }))[0],
  ];
  assert.deepEqual(statuses, [200, 400]);
});

test('AC3: a picture of another type, or over 1 MB, is refused, saying which are taken', async () => {
  const store = new MemoryProfiles();
  const client = await known(store);
  const large = { ...makePicture(), bytes: Buffer.concat([makePicture().bytes, Buffer.alloc(1024 * 1024)]) };
  const gif = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  const disguised = `data:image/png;base64,${Buffer.from('<svg onload=x>').toString('base64')}`;
  const answers: [number, unknown][] = [];
  for (const picture of [gif, disguised, 'https://acme.example/a.png', dataAddress(large)]) {
    answers.push(await sent(client, { person: 'dev-1', picture }));
  }
  assert.deepEqual(
    [answers.map(([status]) => status), JSON.stringify(answers[0]).includes('PNG, JPEG or WebP'), store.kept.size],
    [[400, 400, 400, 400], true, 0],
  );
});

test('a body that changes nothing, or says it wrong, is refused', async () => {
  const client = await known();
  const bodies = [
    { person: 'dev-1' },
    { person: 'dev-1', name: '   ' },
    { person: 'dev-1', name: 'x'.repeat(81) },
    { person: 'dev-1', name: 'Dana', email: makeEmail() },
    { name: 'Dana' },
  ];
  const statuses: number[] = [];
  for (const body of bodies) statuses.push((await sent(client, body))[0]);
  assert.deepEqual(statuses, [400, 400, 400, 400, 400]);
});

test('a photo is given to one who sees the person, the chart open to them or not, and to nobody else', async () => {
  const store = new MemoryProfiles();
  await store.keep(makeEmail('pat'), { picture: makePicture() });
  const seeing = await known(store);
  const narrowed = await known(store, { role: 'client', person: null, access: { projects: [] } });
  const chartless = await known(store, { access: { areas: { chart: 'none' } } });
  const statuses = await Promise.all(
    [seeing, narrowed, chartless].map(async (one) => (await photo(one, 'pm-1/picture'))[0]),
  );
  assert.deepEqual(statuses, [200, 404, 200]);
});
