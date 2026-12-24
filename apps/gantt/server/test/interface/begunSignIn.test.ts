// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cookie a begun sign-in waits in: its proof and the page it started from kept for ten minutes and read back whole,
 * and nothing read from a cookie that holds anything else.
 */
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { test } from 'vitest';
import type { Bound } from '../../src/interface/answering.ts';
import { begunLine, begunSignIn, NO_BEGUN } from '../../src/interface/begunSignIn.ts';
import { makeEmail } from '../factories.ts';
import { cookieHeader, makeProof } from '../signingIn.ts';

/** The proof the server reads from a request with this Cookie header. */
async function readFrom(header: string): Promise<unknown> {
  const app = new Hono<Bound>();
  app.get('/auth/back', (c) => c.json(begunSignIn(c)));
  return (await app.request('/auth/back', { headers: { Cookie: header } })).json();
}

/** The cookie with this value, base64url JSON. */
function valued(value: unknown): string {
  return `vikha_verifier=${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
}

test('the proof goes to the browser closed to scripts, back to /auth only, for ten minutes, and is read back whole', async () => {
  const line = begunLine({ proof: makeProof(), page: '/' });
  assert.deepEqual(
    [line.slice(line.indexOf(';')), await readFrom(cookieHeader([line])), NO_BEGUN],
    [
      '; Path=/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax',
      { proof: { verifier: 'secret-1', state: 'secret-2', nonce: 'secret-3' }, page: '/' },
      'vikha_verifier=; Path=/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    ],
  );
});

test('a cookie with a part missing, empty, too long or added, not JSON, or none at all, begins nothing', async () => {
  const read = await Promise.all(
    [
      valued({ verifier: 'secret-1', state: 'secret-2' }),
      valued(makeProof({ state: '' })),
      valued(makeProof({ nonce: 'n'.repeat(2049) })),
      valued({ ...makeProof(), more: 'x' }),
      'vikha_verifier=secret-1',
      'vikha_other=1',
    ].map(readFrom),
  );
  assert.deepEqual(read, [null, null, null, null, null, null]);
});

test('the page the sign-in started from is kept beside its proof and read back', async () => {
  const line = begunLine({ proof: makeProof(), page: '/workspace/delete' });
  assert.deepEqual(await readFrom(cookieHeader([line])), { proof: makeProof(), page: '/workspace/delete' });
});

test('the trial of a client is kept beside its proof and page, whole or not at all', async () => {
  const trial = { attempt: 'attempt-1', by: makeEmail('nadia'), workspace: 'acme-1' };
  const line = begunLine({ proof: makeProof(), page: '/#/settings', trial });
  const read = [cookieHeader([line]), valued({ ...makeProof(), trial: { attempt: 'attempt-1' } })].map(readFrom);
  assert.deepEqual(await Promise.all(read), [{ proof: makeProof(), page: '/#/settings', trial }, null]);
});

test('the longest page beside the longest proof, a trial’s too, is a cookie a browser keeps: no more than 4096 bytes', () => {
  const state = `https://${'h'.repeat(253)}:65535/auth/back~1800000000~${'s'.repeat(43)}~${'m'.repeat(43)}`;
  const proof = makeProof({ verifier: 'v'.repeat(43), state, nonce: 'n'.repeat(43) });
  const page = `/connect?state=${'a'.repeat(2033)}`;
  const id = 'i'.repeat(36);
  const trial = { attempt: id, by: `${'b'.repeat(64)}@${'d'.repeat(189)}`, workspace: id };
  const lengths = [begunLine({ proof, page }), begunLine({ proof, page, trial })].map((line) => line.length);
  assert.deepEqual(
    lengths.map((length) => length <= 4096),
    [true, true],
  );
});
