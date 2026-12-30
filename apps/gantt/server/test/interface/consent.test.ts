// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The whole sign-in of an MCP client over HTTP: the authorization endpoint shows the consent window or refuses, the
 * window learns what to show, Allow sends the person back with a code and Cancel with access_denied, the code becomes
 * tokens once, the access token calls `/mcp`, and a refresh token becomes new tokens, none half a minute later.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { app } from '../agent.ts';
import { CALLBACK, makeGrant } from '../factories.ts';
import { makeUnaddressedRow } from '../lettingIn.ts';
import {
  allowedOver,
  callWith,
  authorizeQuery,
  authorizingApp,
  CONSENT_HTML,
  exchangeFields,
  isErrorOf,
  posted,
  read,
  readCall,
  toCopy,
  tokenRequest,
  toolsWith,
} from '../authorizing.ts';

/** What a read-only client is told when it calls a tool that records. */
const READ_ONLY =
  'This client may only read: the person who connected it can let it record changes in Settings → Connections';

/** The Acme Agent registered. */
async function registeredApp(): Promise<Awaited<ReturnType<typeof authorizingApp>>> {
  const made = await authorizingApp();
  await made.fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  return made;
}

test('a sound request opens the consent window as HTML, which may never be framed', async () => {
  const { fetch } = await registeredApp();
  const answer = await fetch(toCopy(`/mcp/authorize?${authorizeQuery()}`));
  assert.deepEqual(
    [
      answer.status,
      await answer.text(),
      answer.headers.get('Content-Type'),
      answer.headers.get('X-Frame-Options'),
      answer.headers.get('Content-Security-Policy'),
    ],
    [200, CONSENT_HTML, 'text/html; charset=utf-8', 'DENY', "frame-ancestors 'none'"],
  );
});

test('a request with an unknown client or redirect URI is answered to the person, never redirected', async () => {
  const { fetch } = await registeredApp();
  const answers = [
    await read(await fetch(toCopy(`/mcp/authorize?${authorizeQuery({ client_id: 'client-9' })}`))),
    await read(await fetch(toCopy(`/mcp/authorize?${authorizeQuery({ redirect_uri: 'https://evil.example/cb' })}`))),
  ];
  assert.deepEqual(answers, [
    [401, { error: 'invalid_client', error_description: 'This client is not registered with the copy' }],
    [400, { error: 'invalid_request', error_description: 'The redirect URI is not one the client registered' }],
  ]);
});

/** Requests of a sound client that do not hold, each with its OAuth error, the words of it, and those in an address. */
const FAULTY = [
  [
    { code_challenge_method: 'plain' },
    'invalid_request',
    'A PKCE challenge with the method S256 is required',
    'A+PKCE+challenge+with+the+method+S256+is+required',
  ],
  [
    { resource: 'https://other.acme.example/mcp' },
    'invalid_target',
    'The resource is not this copy’s MCP entry',
    'The+resource+is+not+this+copy%E2%80%99s+MCP+entry',
  ],
] as const;

test.each(FAULTY)(
  'a request with %j of a client nobody let in is answered to the person',
  async (over, error, words) => {
    const { fetch } = await registeredApp();
    const answer = await fetch(toCopy(`/mcp/authorize?${authorizeQuery(over)}`));
    assert.deepEqual(
      [answer.headers.get('Location'), await read(answer)],
      [null, [400, { error, error_description: words }]],
    );
  },
);

test.each(FAULTY)('a request with %j of a client let in goes back to it, empty, with its state', async (...faulty) => {
  const [over, error, , words] = faulty;
  const { fetch, store } = await registeredApp();
  store.grants.set('grant-1', { ...makeGrant({ client: 'client-1' }), isRevoked: false, lastUsedAt: null });
  const answer = await fetch(toCopy(`/mcp/authorize?${authorizeQuery(over)}`));
  assert.deepEqual(
    [answer.status, answer.headers.get('Location'), answer.headers.get('Content-Type'), await answer.text()],
    [302, `${CALLBACK}?error=${error}&error_description=${words}&state=state-1`, 'text/plain; charset=utf-8', ''],
  );
});

test('a build without the consent page says so', async () => {
  const fetch = await app();
  await fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  assert.deepEqual(await read(await fetch(toCopy(`/mcp/authorize?${authorizeQuery()}`))), [
    404,
    { error: 'This build holds no consent page' },
  ]);
});

test('AC6: the window is told the client’s name and the workspace it would work in', async () => {
  const { fetch } = await registeredApp();
  assert.deepEqual(await read(await fetch(toCopy(`/mcp/consent?${authorizeQuery()}`))), [
    200,
    {
      client: { name: 'Acme Agent', host: 'localhost:4100' },
      person: null,
      workspaces: [{ id: 'workspace-1', name: 'Acme' }],
      workspace: 'workspace-1',
      places: [makeUnaddressedRow({ person: null })],
    },
  ]);
});

test('the window is told a client’s name without the signs that are not drawn or turn the words after them around', async () => {
  const { fetch } = await authorizingApp();
  await fetch(posted('/mcp/register', { client_name: 'Acme\u202E \u200BAgent\u0007', redirect_uris: [CALLBACK] }));
  const [, body] = await read(await fetch(toCopy(`/mcp/consent?${authorizeQuery()}`)));
  assert.partialDeepStrictEqual(body, { client: { name: 'Acme Agent', host: 'localhost:4100' } });
});

test('the window asking about an unknown client is refused', async () => {
  const { fetch } = await registeredApp();
  assert.deepEqual(await read(await fetch(toCopy(`/mcp/consent?${authorizeQuery({ client_id: 'client-9' })}`))), [
    401,
    { error: 'invalid_client', error_description: 'This client is not registered with the copy' },
  ]);
});

test('Allow sends the person back with a one-time code and the state', async () => {
  const { fetch } = await authorizingApp();
  assert.deepEqual(await read(await allowedOver(fetch, 'read')), [
    200,
    { redirect: `${CALLBACK}?code=secret-1&state=state-1` },
  ]);
});

test.each([
  [{ workspace: 'workspace-1' }, 200, { redirect: `${CALLBACK}?code=secret-1&state=state-1` }],
  [{ workspace: null }, 200, { redirect: `${CALLBACK}?code=secret-1&state=state-1` }],
  [{ workspace: 'quill-1' }, 403, { error: 'You are not in this workspace', redirect: null }],
])('AC6: Allow in the workspace of %j answers %i', async (over, status, body) => {
  const { fetch } = await registeredApp();
  const answer = { request: authorizeQuery(), answer: 'allow', rights: 'read', ...over };
  assert.deepEqual(await read(await fetch(posted('/mcp/consent', answer))), [status, body]);
});

test('Cancel sends the person back with access_denied and the state', async () => {
  const { fetch } = await registeredApp();
  const answer = await fetch(posted('/mcp/consent', { request: authorizeQuery(), answer: 'cancel' }));
  assert.deepEqual(await read(answer), [
    200,
    { redirect: `${CALLBACK}?error=access_denied&error_description=The+person+cancelled&state=state-1` },
  ]);
});

test.each([
  [
    { request: authorizeQuery({ response_type: 'token' }), answer: 'allow', rights: 'read' },
    'Only the code flow is offered',
    null,
  ],
  [
    { request: authorizeQuery({ client_id: 'client-9' }), answer: 'cancel' },
    'This client is not registered with the copy',
    null,
  ],
  [{ request: authorizeQuery(), answer: 'allow', rights: 'admin' }, 'Invalid input', null],
])(
  'an answer to an unsound request, %j, of a client nobody let in is refused and leads nowhere',
  async (body, error, redirect) => {
    const { fetch } = await registeredApp();
    assert.deepEqual(await read(await fetch(posted('/mcp/consent', body))), [400, { error, redirect }]);
  },
);

test('an answer posted from another site is refused before it is read', async () => {
  const { fetch, store } = await registeredApp();
  const request = posted('/mcp/consent', { request: authorizeQuery(), answer: 'allow', rights: 'propose' });
  request.headers.set('Origin', 'https://evil.example');
  assert.deepEqual([(await fetch(request)).status, store.codes.size], [403, 0]);
});

test('the code becomes tokens once, and the access token of a read-and-propose grant lists the tools', async () => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'propose');
  const tokens = await read(await fetch(tokenRequest(exchangeFields())));
  const again = await read(await fetch(tokenRequest(exchangeFields())));
  const listed = await fetch(toolsWith('secret-2'));
  assert.deepEqual(
    [tokens, again, listed.status],
    [
      [
        200,
        {
          access_token: 'secret-2',
          token_type: 'Bearer',
          expires_in: 3600,
          refresh_token: 'secret-3',
          scope: 'read propose',
        },
      ],
      [400, { error: 'invalid_grant', error_description: 'The code was used already' }],
      401,
    ],
  );
});

test('an access token of a read-and-propose grant calls /mcp', async () => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'propose');
  await fetch(tokenRequest(exchangeFields()));
  assert.equal((await fetch(toolsWith('secret-2'))).status, 200);
});

test('a read-only grant reads through /mcp and is refused every tool that records', async () => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'read');
  await fetch(tokenRequest(exchangeFields()));
  const plan = await readCall(await fetch(callWith('secret-2', 'read_plan')));
  const record = await readCall(await fetch(callWith('secret-2', 'refresh_plan')));
  const content = [READ_ONLY, '{"workspace":{"name":"Acme","address":"acme"}}'].map((text) => ({ type: 'text', text }));
  assert.deepEqual(
    [plan[0], isErrorOf(plan[1]), record],
    [200, undefined, [200, { jsonrpc: '2.0', id: 1, result: { content, isError: true } }]],
  );
});

test('a refresh token becomes new tokens that call /mcp, and sent again half a minute later ends the connection', async () => {
  const { fetch, moment } = await authorizingApp();
  await allowedOver(fetch, 'propose');
  await fetch(tokenRequest(exchangeFields()));
  const refresh = { grant_type: 'refresh_token', client_id: 'client-1', refresh_token: 'secret-3' };
  const next = await read(await fetch(tokenRequest(refresh)));
  const works = await fetch(toolsWith('secret-4'));
  moment.at += 30;
  const again = await read(await fetch(tokenRequest(refresh)));
  assert.deepEqual(
    [next, works.status, again, (await fetch(toolsWith('secret-4'))).status],
    [
      [
        200,
        {
          access_token: 'secret-4',
          token_type: 'Bearer',
          expires_in: 3600,
          refresh_token: 'secret-5',
          scope: 'read propose',
        },
      ],
      200,
      [400, { error: 'invalid_grant', error_description: 'The refresh token was used or revoked' }],
      401,
    ],
  );
});
