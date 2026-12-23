// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The Cookie header a request came with, and the one its browser sends after the answer. */
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { test } from 'vitest';
import type { Bound } from '../../src/interface/answering.ts';
import { cookie, cookieIn, cookiesAfter, sentCookies } from '../../src/interface/cookies.ts';
import { inviteLine, NO_INVITE } from '../../src/interface/inviteCookie.ts';

/** The header sent and the one after an answer that sets `open` and drops `kept`, for a request with these headers. */
async function headersFor(headers: Record<string, string>): Promise<readonly string[]> {
  const seen: string[] = [];
  const app = new Hono<Bound>();
  app.get('/', (c) => {
    c.header('Set-Cookie', cookie('open', 'two', { path: '/', seconds: 60 }), { append: true });
    c.header('Set-Cookie', cookie('kept', '', { path: '/', seconds: 0 }), { append: true });
    seen.push(sentCookies(c), cookiesAfter(c));
    return c.body(null);
  });
  await app.request('/', { headers });
  return seen;
}

test('after an answer its cookies come before the ones sent, so what it set or dropped is what is read', async () => {
  const [sent = '', after = ''] = await headersFor({ Cookie: 'open=one; kept=yes; theme=dark' });
  assert.deepEqual(
    [sent, after, ['open', 'kept', 'theme', 'none'].map((name) => cookieIn(after, name))],
    [
      'open=one; kept=yes; theme=dark',
      'open=two; kept=; open=one; kept=yes; theme=dark',
      ['two', '', 'dark', undefined],
    ],
  );
});

test('an opened invitation is kept for an hour for the whole copy, closed to scripts, and dropped the same way', () => {
  assert.deepEqual(
    [inviteLine('secret-1'), NO_INVITE],
    [
      'vikha_invite=secret-1; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax',
      'vikha_invite=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    ],
  );
});

test('a request without cookies came with an empty header', async () => {
  assert.deepEqual(await headersFor({}), ['', 'open=two; kept=; ']);
});
