// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in and out over HTTP: the start, the answer coming back, the session in cookies the page cannot read, every
 * `/api` route closed without it, the way out, and a copy without sign-in left as it was.
 *
 * @remarks
 * The sign-in server is in memory (`test/signingIn.ts`): Dana's code `code-1` with the verifier `secret-1`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { doorOf, SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets } from '../access.ts';
import { ask, folder, get, KeptReports, running, services } from '../serving.ts';
import { cookieHeader, cookiesSet, makeOwnerSession, makeProof, makeSignedIn, MemoryIdentities } from '../signingIn.ts';

/** Who belongs to the copy's other workspaces: nobody, as the fixtures' copy holds no other. */
const nobody = (): Promise<boolean> => Promise.resolve(false);

/** Run the body with sign-in set up over this server in memory. */
async function signingIn<T>(
  identities: MemoryIdentities,
  body: (url: string) => Promise<T>,
  hosts: ReadonlySet<string> = new Set(),
): Promise<T> {
  const root = folder();
  const served = await services(root, new KeptReports());
  const signedInto = {
    ...served,
    signIn: new SignInService(identities, new CountingSecrets(), doorOf(served.workspace, nobody)),
  };
  return running(signedInto, root, body, hosts);
}

/** Start a sign-in and bring Dana's answer back: the cookies the browser then holds, and where it was sent. */
async function signedIn(
  url: string,
  code = 'code-1',
): Promise<{ readonly cookies: string; readonly location: string }> {
  const started = await ask(`${url}/auth/start/google`);
  const verifier = cookieHeader(cookiesSet(started.headers['set-cookie']));
  const back = await ask(`${url}/auth/back?code=${code}`, { headers: { Cookie: verifier } });
  return { cookies: cookieHeader(cookiesSet(back.headers['set-cookie'])), location: back.headers['location'] ?? '' };
}

/** Sign Dana in, let her access token expire, then ask this path: the status and the cookies the answer sets. */
async function afterExpiry(path: string): Promise<readonly [number, string[]]> {
  const identities = new MemoryIdentities();
  return signingIn(identities, async (url) => {
    const { cookies } = await signedIn(url);
    identities.live.delete('access-1');
    const answer = await ask(`${url}${path}`, { headers: { Cookie: cookies } });
    return [answer.status, cookiesSet(answer.headers['set-cookie'])] as const;
  });
}

/** The cookie a begun sign-in waits in, base64url JSON: verifier `secret-1`, state `secret-2`, nonce `secret-3`. */
const BEGUN = 'vikha_verifier=eyJ2ZXJpZmllciI6InNlY3JldC0xIiwic3RhdGUiOiJzZWNyZXQtMiIsIm5vbmNlIjoic2VjcmV0LTMifQ';

/** Dana's account's own cookie: one per account, named by a hash of her id at the sign-in server, and the second. */
const DANA_COOKIE = 'vikha_in_a7fd12a9bcb204ffd22cd_1800000000';

/**
 * The value of Dana's cookie, base64url JSON: her way in (the account's session, `access-1` and `refresh-1`, her
 * email) and Acme (`workspace-1`) entered with it.
 */
const DANA_SIGNED_IN =
  'eyJ3YXkiOnsia2luZCI6ImFjY291bnQiLCJzZXNzaW9uIjp7ImFjY2VzcyI6ImFjY2Vzcy0xIiwicmVmcmVzaCI6InJlZnJlc2gtMSJ9LCJlbWFpbCI6ImRhbmFAYWNtZS5leGFtcGxlIn0sImVudGVyZWQiOlt7ImlkIjoid29ya3NwYWNlLTEiLCJuYW1lIjoiQWNtZSJ9XX0';

/** The same after her session was renewed to `access-2` and `refresh-2`. */
const DANA_RENEWED =
  'eyJ3YXkiOnsia2luZCI6ImFjY291bnQiLCJzZXNzaW9uIjp7ImFjY2VzcyI6ImFjY2Vzcy0yIiwicmVmcmVzaCI6InJlZnJlc2gtMiJ9LCJlbWFpbCI6ImRhbmFAYWNtZS5leGFtcGxlIn0sImVudGVyZWQiOlt7ImlkIjoid29ya3NwYWNlLTEiLCJuYW1lIjoiQWNtZSJ9XX0';

/** The attributes of a cookie kept thirty days. */
const KEPT_30 = 'Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax';

test('a copy without sign-in asks who enters, by name, and keeps its routes open', async () => {
  const root = folder();
  const served = { ...(await services(root, new KeptReports())), signIn: null };
  const [session, plan] = await running(served, root, (url) =>
    Promise.all([get(`${url}/api/session`), get(`${url}/api/plan`)]),
  );
  assert.deepEqual([session, plan[0]], [[401, { error: 'Enter first', ways: ['name'], empty: false, names: [] }], 200]);
});

test('without a session every api route answers 401 and the page itself still loads', async () => {
  const answers = await signingIn(new MemoryIdentities(), async (url) => [
    (await get(`${url}/api/plan`))[0],
    (await get(`${url}/api/settings`))[0],
    (await ask(`${url}/`)).status,
    (await ask(`${url}/health`)).status,
    (await ask(`${url}/.well-known/oauth-protected-resource`)).status,
  ]);
  assert.deepEqual(answers, [401, 401, 200, 200, 200]);
});

test('starting sends the browser to the sign-in server with a challenge and keeps its proof in a closed cookie', async () => {
  const started = await signingIn(new MemoryIdentities(), (url) =>
    ask(`${url}/auth/start/google`).then((answer) => ({ ...answer, url })),
  );
  const back = encodeURIComponent(`${started.url}/auth/back`);
  assert.deepEqual(
    [started.status, started.headers['location'], started.headers['set-cookie']],
    [
      302,
      `https://signin.acme.example/authorize?with=google&back=${back}&challenge=secret-1`,
      `${BEGUN}; Path=/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    ],
  );
});

test('AC1: the answer coming back keeps the account in its own cookie with the workspace it entered, which opens the api and names them', async () => {
  const [{ location, cookies }, plan, session] = await signingIn(new MemoryIdentities(), async (url) => {
    const done = await signedIn(url);
    return [
      done,
      (await get(`${url}/api/plan`, { headers: { Cookie: done.cookies } }))[0],
      await get(`${url}/api/session`, { headers: { Cookie: done.cookies } }),
    ] as const;
  });
  assert.deepEqual(
    [location, cookies, plan, session],
    ['/', `${DANA_COOKIE}=${DANA_SIGNED_IN}; vikha_workspace=workspace-1`, 200, makeOwnerSession()],
  );
});

test('a session cookie is closed to the page, sent only over https and kept for thirty days', async () => {
  const set = await signingIn(new MemoryIdentities(), async (url) => {
    const started = await ask(`${url}/auth/start/google`);
    const verifier = cookieHeader(cookiesSet(started.headers['set-cookie']));
    return cookiesSet(
      (await ask(`${url}/auth/back?code=code-1`, { headers: { Cookie: verifier } })).headers['set-cookie'],
    );
  });
  assert.deepEqual(set, [
    `${DANA_COOKIE}=${DANA_SIGNED_IN}; ${KEPT_30}`,
    `vikha_workspace=workspace-1; ${KEPT_30}`,
    'vikha_verifier=; Path=/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
  ]);
});

test('the answer reaches the sign-in server with its state, the address it came to and the proof kept for it', async () => {
  const identities = new MemoryIdentities();
  const url = await signingIn(identities, async (at) => {
    const headers = { Cookie: BEGUN };
    await ask(`${at}/auth/back?code=code-9&state=state-9`, { headers });
    await ask(`${at}/auth/back?code=code-9`, { headers });
    return at;
  });
  const back = `${url}/auth/back`;
  assert.deepEqual(identities.answered, [
    [{ code: 'code-9', state: 'state-9', back }, makeProof()],
    [{ code: 'code-9', state: '', back }, makeProof()],
  ]);
});

test('a sign-in the person cancelled goes back to the page with its reason and no session', async () => {
  const back = await signingIn(new MemoryIdentities(), (url) =>
    ask(`${url}/auth/back?error=access_denied&error_description=The+person+cancelled`),
  );
  assert.deepEqual(
    [back.status, back.headers['location'], cookiesSet(back.headers['set-cookie'])],
    [
      302,
      '/?signIn=The%20person%20cancelled',
      ['vikha_verifier=; Path=/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax'],
    ],
  );
});

test('a code the server refuses, or one without its verifier, keeps nobody signed in', async () => {
  const [refused, unproven] = await signingIn(new MemoryIdentities(), async (url) => [
    await signedIn(url, 'code-9'),
    (await ask(`${url}/auth/back?code=code-1`)).headers['location'],
  ]);
  assert.deepEqual(
    [refused, unproven],
    [
      { cookies: '', location: '/?signIn=The%20code%20is%20not%20valid' },
      '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again',
    ],
  );
});

test('signing out ends the session at the server, clears the cookies, and the old cookies open nothing', async () => {
  const identities = new MemoryIdentities();
  const [out, after] = await signingIn(identities, async (url) => {
    const { cookies } = await signedIn(url);
    const ended = await ask(`${url}/api/sign-out`, { method: 'POST', headers: { Cookie: cookies } });
    return [ended, (await get(`${url}/api/plan`, { headers: { Cookie: cookies } }))[0]] as const;
  });
  assert.deepEqual(
    [out.status, cookiesSet(out.headers['set-cookie']), identities.ended, after],
    [
      204,
      [
        `${DANA_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
        'vikha_workspace=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
      ],
      ['access-1'],
      401,
    ],
  );
});

test("an expired access token is renewed with the refresh token, and the new pair goes back in the account's cookie", async () => {
  assert.deepEqual(await afterExpiry('/api/plan'), [200, [`${DANA_COOKIE}=${DANA_RENEWED}; ${KEPT_30}`]]);
});

test('a copy without sign-in has no way to sign in, and signing out there only forgets who entered', async () => {
  const root = folder();
  const served = { ...(await services(root, new KeptReports())), signIn: null };
  const statuses = await running(served, root, async (url) => [
    (await get(`${url}/auth/start/google`))[0],
    (await ask(`${url}/api/sign-out`, { method: 'POST' })).status,
  ]);
  assert.deepEqual(statuses, [404, 204]);
});

test('a way of signing in the copy does not offer is not found', async () => {
  const status = await signingIn(new MemoryIdentities(), async (url) => (await get(`${url}/auth/start/apple`))[0]);
  assert.equal(status, 404);
});

test('without a session the copy names the ways it can be signed in to', async () => {
  const session = await signingIn(new MemoryIdentities(), (url) => get(`${url}/api/session`));
  assert.deepEqual(session, [401, { error: 'Sign in first', ways: ['google', 'name'], empty: false, names: [] }]);
});

test('the sign-in comes back over https to a named host, and over plain http to this machine', async () => {
  const backs = await signingIn(
    new MemoryIdentities(),
    async (url) => {
      const port = new URL(url).port;
      const starts = ['127.0.0.1', 'localhost', 'vikha.local'].map((host) =>
        ask(`${url}/auth/start/google`, { headers: { Host: `${host}:${port}` } }),
      );
      return (await Promise.all(starts)).map((answer) =>
        decodeURIComponent(/back=(?<back>[^&]+)/u.exec(answer.headers['location'] ?? '')?.groups?.['back'] ?? ''),
      );
    },
    new Set(['vikha.local']),
  );
  assert.deepEqual(
    backs.map((back) => back.replace(/:\d+/u, ':port')),
    ['http://127.0.0.1:port/auth/back', 'http://localhost:port/auth/back', 'https://vikha.local:port/auth/back'],
  );
});

test('the closed routes say why, the consent needs a session too, and a way not offered is plainly not found', async () => {
  const answers = await signingIn(new MemoryIdentities(), async (url) => [
    await get(`${url}/api/plan`),
    await get(`${url}/mcp/consent`, { method: 'POST', body: '{}' }),
    await get(`${url}/auth/start/apple`),
  ]);
  assert.deepEqual(answers, [
    [401, { error: 'Sign in first' }],
    [401, { error: 'Sign in first' }],
    [404, { error: 'Not Found' }],
  ]);
});

test('the session cookie is found among others, keeps an = in its value, and an empty one is none', async () => {
  const identities = new MemoryIdentities();
  identities.live.set('tok=en', makeSignedIn());
  const statuses = await signingIn(identities, async (url) =>
    Promise.all(
      ['theme=dark; vikha_access=tok=en', 'vikha_access=; theme=dark', 'theme=dark'].map(
        async (cookies) => (await get(`${url}/api/plan`, { headers: { Cookie: cookies } }))[0],
      ),
    ),
  );
  assert.deepEqual(statuses, [200, 401, 401]);
});

test('asking who is signed in renews an expired access token too', async () => {
  const [status, set] = await afterExpiry('/api/session');
  assert.deepEqual([status, set.map((line) => line.split(';')[0])], [200, [`${DANA_COOKIE}=${DANA_RENEWED}`]]);
});

test('the way in and the way out are never cached', async () => {
  const [started, out] = await signingIn(new MemoryIdentities(), async (url) => {
    const { cookies } = await signedIn(url);
    return [
      await ask(`${url}/auth/start/google`),
      await ask(`${url}/api/sign-out`, { method: 'POST', headers: { Cookie: cookies } }),
    ];
  });
  assert.deepEqual([started.headers['cache-control'], out.headers['cache-control']], ['no-store', 'no-store']);
});

test('a closed route written with escaped letters is closed too', async () => {
  const answers = await signingIn(new MemoryIdentities(), async (url) => [
    (await ask(`${url}/%61pi/plan`)).status,
    (await ask(`${url}/api/%70lan`)).status,
    (await ask(`${url}/%6Dcp/consent`, { method: 'POST', body: '{}' })).status,
  ]);
  assert.deepEqual(answers, [401, 401, 401]);
});
