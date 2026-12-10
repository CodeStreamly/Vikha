/**
 * The NBU adapter: what it asks and how it reads the answer (a fake sender, never the network).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { NBU, NbuApi } from '../../src/infrastructure/nbu.ts';
import { answer } from '../http.ts';

/** A sender giving this answer and keeping what it was asked. */
function sender(given: HttpAnswer): readonly [(request: HttpRequest) => Promise<HttpAnswer>, HttpRequest[]] {
  const asked: HttpRequest[] = [];
  return [(request) => (asked.push(request), Promise.resolve(given)), asked];
}

test('hryvnias per unit of that day', async () => {
  const [send, asked] = sender(answer([{ r030: 978, txt: 'Euro', rate: 48.3, cc: 'EUR', exchangedate: '01.12.2026' }]));
  assert.equal(await new NbuApi(send).uah('2026-12-01', 'EUR'), 48.3);
  assert.deepEqual(asked, [{ method: 'GET', url: `${NBU}?valcode=EUR&date=20261201&json=`, timeout: 8 }]);
});

test('no rate for a currency the NBU does not set', async () => {
  assert.equal(await new NbuApi(sender(answer([]))[0]).uah('2026-12-01', 'USDT'), null);
});

test('an error answer throws', async () => {
  await assert.rejects(new NbuApi(sender(answer('busy', 503))[0]).uah('2026-12-01', 'EUR'), /HTTP 503/);
});
