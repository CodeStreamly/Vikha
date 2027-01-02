// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving all of the copy's data from Settings (#260): the place is chosen first, the file is whole there or not at all,
 * the server is told only of a file that is, and only one who may save the data is offered it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackupKeeper, type BackupSource } from '../../../src/application/backup.ts';
import { backupSource, MemoryPlaces, streamOf } from '../../backingUp.ts';
import { reporter } from '../../fixtures.ts';

/** The keeper over this server, seven and then forty seconds past 10:31 in Kyiv, with the person's places and the reports. */
function keeping(source: BackupSource = backupSource(), places = new MemoryPlaces()) {
  const reports = reporter();
  const moments = ['2026-12-30T08:31:07Z', '2026-12-30T08:31:40Z'].map((at) => new Date(at));
  const now = (): { at: Date; zone: string } => ({ at: moments.shift() ?? assert.fail(), zone: 'Europe/Kyiv' });
  const keeper = new BackupKeeper({ source, places, now, reporter: reports });
  return { places, reports, keeper };
}

void test('the data is saved under the name the person gave, and what was saved is said', async () => {
  const { places, keeper } = keeping();
  const saved = await keeper.save();
  assert.deepEqual(saved, {
    ...{ file: 'my copy.dump', at: '2027-01-15T08:00:00.000Z' },
    ...{ items: 7, payments: 5, people: 3 },
  });
  assert.deepEqual([...places.kept], [['my copy.dump', 'invented data']]);
  assert.deepEqual(places.left, []);
});

void test('the name offered is the day and the time on the person’s own clock, two of one minute told apart', async () => {
  const { places, keeper } = keeping();
  await keeper.save();
  await keeper.save();
  assert.deepEqual(places.offered, ['vikha-2026-12-30-103107.dump', 'vikha-2026-12-30-103140.dump']);
});

void test('the place is asked for before the server is, as a browser opens its window only at the press', async () => {
  const asked: string[] = [];
  const make: BackupSource['make'] = () => {
    asked.push('server');
    return backupSource().make();
  };
  const { places, keeper } = keeping({ ...backupSource(), make });
  const choosing = places.choose.bind(places);
  places.choose = (name) => {
    asked.push('place');
    return choosing(name);
  };
  await keeper.save();
  assert.deepEqual(asked, ['place', 'server']);
});

void test('when the person chooses no place, no file is made, nothing is said and the last one stays', async () => {
  const { places, reports, keeper } = keeping({
    ...backupSource(),
    make: () => Promise.reject(new Error('a file was made')),
  });
  places.named = null;
  await keeper.open();
  assert.equal(await keeper.save(), null);
  assert.deepEqual([keeper.props().backupAt, reports.reports], ['2026-12-29T21:05:00Z', []]);
});

void test('a refusal of the server is said as it is, and the place is left with nothing in it', async () => {
  const { places, reports, keeper } = keeping({
    ...backupSource(),
    make: () => Promise.reject(new Error('The data is being saved already: wait for that file')),
  });
  await assert.rejects(keeper.save(), /^Error: The data is being saved already: wait for that file$/u);
  assert.deepEqual([places.left, [...places.kept]], [['my copy.dump'], []]);
  assert.deepEqual(reports.reports, [
    ['The data is being saved already: wait for that file', { action: 'save all of the data' }],
  ]);
});

void test('a file cut short on its way is not kept, and how much of it came is said', async () => {
  const { places, keeper } = keeping(backupSource({ content: streamOf('invented') }));
  await assert.rejects(keeper.save(), /^Error: only 8 of 13 bytes came: try again$/u);
  assert.deepEqual([places.left, [...places.kept]], [['my copy.dump'], []]);
});

void test('a place that could not be cleaned is reported, and the person is told why nothing was saved', async () => {
  const { places, reports, keeper } = keeping(backupSource({ content: streamOf('invented') }));
  const choosing = places.choose.bind(places);
  places.choose = async (name) => {
    const place = await choosing(name);
    return place === null ? null : { ...place, leave: () => Promise.reject(new Error('the disk is away')) };
  };
  await assert.rejects(keeper.save(), /^Error: only 8 of 13 bytes came: try again$/u);
  assert.deepEqual(reports.reports, [
    ['the disk is away', { action: 'take away the file that did not come' }],
    ['only 8 of 13 bytes came: try again', { action: 'save all of the data' }],
  ]);
});

void test('the server is told the moment of the file once it is whole in its place', async () => {
  const [done, places]: [string[], MemoryPlaces] = [[], new MemoryPlaces()];
  const kept: BackupSource['kept'] = (at) => {
    done.push(`told ${at} with ${places.kept.get('my copy.dump') ?? 'nothing'} kept`);
    return Promise.resolve();
  };
  await keeping({ ...backupSource(), kept }, places).keeper.save();
  assert.deepEqual(done, ['told 2027-01-15T08:00:00.000Z with invented data kept']);
});

void test('the server is told of no file that did not come whole, and the last one stays as it was', async () => {
  const told: string[] = [];
  const kept: BackupSource['kept'] = (at) => {
    told.push(at);
    return Promise.resolve();
  };
  const { keeper } = keeping({ ...backupSource({ content: streamOf('invented') }), kept });
  await keeper.open();
  await assert.rejects(keeper.save(), /^Error: only 8 of 13 bytes came: try again$/u);
  assert.deepEqual([told, keeper.props().backupAt], [[], '2026-12-29T21:05:00Z']);
});

void test('once the file is kept, its moment is the last one the page shows', async () => {
  const { keeper } = keeping();
  await keeper.open();
  await keeper.save();
  assert.equal(keeper.props().backupAt, '2027-01-15T08:00:00.000Z');
});

void test('a server that could not be told is reported, and the file the person has is said as saved', async () => {
  const { places, reports, keeper } = keeping({
    ...backupSource(),
    kept: () => Promise.reject(new Error('HTTP 500')),
  });
  assert.equal((await keeper.save())?.file, 'my copy.dump');
  assert.deepEqual([places.left, keeper.props().backupAt], [[], '2027-01-15T08:00:00.000Z']);
  assert.deepEqual(reports.reports, [['HTTP 500', { action: 'tell the server that the data was saved' }]]);
});

void test('one who may save the data is told when it was last saved, and is offered saving it', async () => {
  const { places, keeper } = keeping();
  const before = keeper.props();
  await keeper.open();
  const { backupAt, onBackup } = keeper.props();
  await onBackup?.();
  assert.deepEqual([before, backupAt, places.kept.size], [{}, '2026-12-29T21:05:00Z', 1]);
});

void test('data never saved is told so, and saving it is offered', async () => {
  const { keeper } = keeping({ ...backupSource(), last: () => Promise.resolve({ at: null }) });
  await keeper.open();
  const props = keeper.props();
  assert.deepEqual([props.backupAt, Object.keys(props)], [null, ['backupAt', 'onBackup']]);
});

void test('one who may not save the data is handed nothing of it', async () => {
  const { reports, keeper } = keeping({ ...backupSource(), last: () => Promise.resolve(null) });
  await keeper.open();
  assert.deepEqual([keeper.props(), reports.reports], [{}, []]);
});

void test('while it is not known when the data was last saved, nothing is offered and the failure is reported', async () => {
  const { reports, keeper } = keeping({ ...backupSource(), last: () => Promise.reject(new Error('HTTP 500')) });
  await keeper.open();
  assert.deepEqual(
    [keeper.props(), reports.reports],
    [{}, [['HTTP 500', { action: 'read when the data was last saved' }]]],
  );
});
