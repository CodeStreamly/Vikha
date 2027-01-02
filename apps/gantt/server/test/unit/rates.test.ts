// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The official rates: of a day for money received, and those offered today, over a source and lists kept in memory.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { StoppedMoment } from '../access.ts';
import { AwayRates, FakeRates, makeDayRates, MemoryRates, ratesOver } from '../rates.ts';
import { KeptReports } from '../serving.ts';

/** The day the clock of the tests stands on. */
const TODAY = '2026-12-03';

test('AC6: money received in hryvnias gets the rate of its day', async () => {
  assert.equal(await ratesOver().usdPer('2026-12-01', 'UAH'), 0.02381);
});

test('two currencies of one day are one request, and the next asks for none', async () => {
  const source = new FakeRates();
  const rates = ratesOver({ source });
  const together = await Promise.all([rates.usdPer('2026-12-01', 'EUR'), rates.usdPer('2026-12-01', 'PLN')]);
  assert.deepEqual(
    [together, await rates.usdPer('2026-12-01', 'EUR'), source.asked],
    [[1.15, 0.25], 1.15, ['2026-12-01']],
  );
});

test('a dollar is a dollar, a currency not in the list has no rate, and a day after today is refused', async () => {
  const source = new FakeRates();
  const rates = ratesOver({ source });
  assert.deepEqual([await rates.usdPer('2026-12-01', 'USD'), source.asked], [1, []]);
  assert.equal(await rates.usdPer('2026-12-01', 'USDT'), null);
  await assert.rejects(rates.usdPer('2026-12-04', 'EUR'), new RefusedError('no rate for a day after today'));
});

test('a source that is down is told to who asks for the rate of a day, and is asked again next time', async () => {
  const source = new FakeRates();
  const rates = ratesOver({ source });
  await assert.rejects(rates.usdPer('2025-12-01', 'EUR'), /NBU down/u);
  await assert.rejects(rates.usdPer('2025-12-01', 'EUR'), /NBU down/u);
  assert.deepEqual(source.asked, ['2025-12-01', '2025-12-01']);
});

test("a past day is kept under itself whatever day its list is of, today's only once it is out", async () => {
  const cache = new MemoryRates();
  const source = new FakeRates({ '2026-11-29': makeDayRates('2026-11-27'), [TODAY]: makeDayRates('2026-12-02') });
  const rates = ratesOver({ source, cache });
  assert.deepEqual([await rates.usdPer('2026-11-29', 'EUR'), await rates.usdPer(TODAY, 'EUR')], [1.15, 1.15]);
  assert.deepEqual([...cache.kept.keys()], ['2026-11-29']);
});

test("today's rates are offered and kept, and asked for once", async () => {
  const [source, cache] = [new FakeRates(), new MemoryRates()];
  const rates = ratesOver({ source, cache });
  const offered = await rates.offered(TODAY);
  assert.deepEqual([offered, await rates.offered(TODAY)], [makeDayRates(), makeDayRates()]);
  assert.deepEqual([source.asked, [...cache.kept.keys()]], [[TODAY], [TODAY]]);
});

test('AC5: the latest list kept stands in for a source that does not answer, left alone for ten minutes', async () => {
  const [moment, reporter, cache] = [new StoppedMoment(), new KeptReports(), new MemoryRates()];
  await cache.keep('2026-11-25', makeDayRates('2026-11-25'));
  await cache.keep('2026-12-01', makeDayRates('2026-12-01'));
  const source = new FakeRates({ [TODAY]: new Error('timed out') });
  const rates = ratesOver({ source, cache, moment, reporter });
  const first = await rates.ofDay(TODAY);
  moment.at += 599;
  const second = await rates.ofDay(TODAY);
  source.given.delete(TODAY);
  moment.at += 1;
  const third = await rates.ofDay(TODAY);
  assert.deepEqual([first?.day, second?.day, third?.day], ['2026-12-01', '2026-12-01', TODAY]);
  assert.deepEqual(
    [source.asked, reporter.reports],
    [[TODAY, TODAY], [[new Error('timed out'), { action: 'read the rates of the day' }]]],
  );
});

test('AC5: nobody who asks what is offered waits for a source that hangs, once there is any answer', async () => {
  const [moment, cache] = [new StoppedMoment(), new MemoryRates()];
  const source = new FakeRates({ [TODAY]: null });
  const rates = ratesOver({ source, cache, moment });
  const first = await rates.offered(TODAY);
  moment.at += 600;
  Object.assign(source, { on: () => new Promise(() => undefined) });
  assert.deepEqual([first, await rates.offered(TODAY)], [null, null]);
  await cache.keep('2026-12-01', makeDayRates('2026-12-01'));
  assert.equal((await rates.offered('2026-12-04'))?.day, '2026-12-01');
});

test('the source is asked while the list kept is offered, and the next to ask is offered its own', async () => {
  const [source, cache] = [new FakeRates(), new MemoryRates()];
  await cache.keep('2026-12-02', makeDayRates('2026-12-02'));
  const rates = ratesOver({ source, cache });
  const together = await Promise.all([rates.offered(TODAY), rates.offered(TODAY), rates.ofDay(TODAY)]);
  assert.deepEqual(
    [...together, await rates.offered(TODAY)].map((list) => list?.day),
    ['2026-12-02', '2026-12-02', TODAY, TODAY],
  );
  assert.deepEqual(source.asked, [TODAY]);
});

test('a source that fails is told of once, however many ask before it answers', async () => {
  const [reporter, failure] = [new KeptReports(), new Error('timed out')];
  const rates = ratesOver({ source: new FakeRates({ [TODAY]: failure }), reporter });
  await Promise.all([rates.offered(TODAY), rates.offered(TODAY), rates.ofDay(TODAY)]);
  assert.deepEqual(reporter.reports, [[failure, { action: 'read the rates of the day' }]]);
});

test('AC5: a list kept more than ten days ago does not stand in, and nothing is offered', async () => {
  const cache = new MemoryRates();
  await cache.keep('2026-11-22', makeDayRates('2026-11-22'));
  const source = new FakeRates({ [TODAY]: null });
  assert.equal(await ratesOver({ source, cache }).offered(TODAY), null);
  await cache.keep('2026-11-23', makeDayRates('2026-11-23'));
  assert.equal((await ratesOver({ source, cache }).offered(TODAY))?.day, '2026-11-23');
});

test('AC5: with the lists kept away too nothing is offered, and both failures are told', async () => {
  const reporter = new KeptReports();
  const cache = new MemoryRates();
  const away = new Error('no database');
  Object.assign(cache, { whole: () => Promise.reject(away), latest: () => Promise.reject(away) });
  assert.equal(await ratesOver({ cache, reporter }).ofDay(TODAY), null);
  assert.deepEqual(reporter.reports, [
    [away, { action: 'read the rates of the day' }],
    [away, { action: 'read the rates kept' }],
  ]);
});

test('rates not read for the database alone are looked for again by the next ask, not in ten minutes', async () => {
  const source = new FakeRates();
  const rates = ratesOver({ source, cache: new AwayRates(1, 2) });
  const [first, next] = [await rates.ofDay(TODAY), await rates.ofDay(TODAY)];
  assert.deepEqual([first, next?.day, source.asked], [null, TODAY, [TODAY]]);
});

test.each([
  ['the day’s own list', 1, 1],
  ['those of the days before it', 2, 2],
])('with the database away for %s alone the next ask looks again', async (_what, away, asked) => {
  const [source, cache] = [new FakeRates({ [TODAY]: null }), new AwayRates(away)];
  await cache.keep('2026-12-01', makeDayRates('2026-12-01'));
  const rates = ratesOver({ source, cache });
  await rates.ofDay(TODAY);
  assert.deepEqual([(await rates.ofDay(TODAY))?.day, source.asked.length], ['2026-12-01', asked]);
});

test('a list of an earlier day is offered with its day, and the source is asked again in ten minutes', async () => {
  const [moment, source] = [new StoppedMoment(), new FakeRates({ [TODAY]: makeDayRates('2026-12-02') })];
  const rates = ratesOver({ source, moment });
  const days = [(await rates.offered(TODAY))?.day, (await rates.offered(TODAY))?.day];
  source.given.delete(TODAY);
  moment.at += 600;
  assert.deepEqual([...days, (await rates.ofDay(TODAY))?.day], ['2026-12-02', '2026-12-02', TODAY]);
  assert.deepEqual(source.asked, [TODAY, TODAY]);
});

test("the day's own rates, once known, are asked for no more, of the lists kept neither", async () => {
  const [moment, reporter, cache] = [new StoppedMoment(), new KeptReports(), new MemoryRates()];
  const rates = ratesOver({ cache, moment, reporter });
  await rates.ofDay(TODAY);
  cache.whole = () => Promise.reject(new Error('no database'));
  moment.at += 600;
  assert.deepEqual([await rates.ofDay(TODAY), reporter.reports], [makeDayRates(), []]);
});

test("yesterday's rates are held for a company whose day it still is, those of the day before are not", async () => {
  const [reporter, cache] = [new KeptReports(), new MemoryRates()];
  const rates = ratesOver({ cache, reporter });
  for (const day of [TODAY, '2026-12-04', '2026-12-05']) await rates.ofDay(day);
  const away = new Error('no database');
  Object.assign(cache, { whole: () => Promise.reject(away), latest: () => Promise.reject(away) });
  const [yesterday, before] = [await rates.ofDay('2026-12-04'), await rates.ofDay(TODAY)];
  assert.deepEqual([yesterday?.day, before], ['2026-12-04', null]);
});

test('two companies on two days are each given the rates of their own', async () => {
  const source = new FakeRates();
  const rates = ratesOver({ source });
  const days = [TODAY, '2026-12-04', TODAY, '2026-12-06', TODAY];
  const given = await days.reduce<Promise<(string | undefined)[]>>(
    async (told, day) => [...(await told), (await rates.ofDay(day))?.day],
    Promise.resolve([]),
  );
  assert.deepEqual([given, source.asked], [days, [TODAY, '2026-12-04', '2026-12-06']]);
});
