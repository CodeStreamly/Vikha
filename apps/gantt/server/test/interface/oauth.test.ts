// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's authorization server over HTTP: the discovery documents an MCP client reads first, dynamic client
 * registration, and the token endpoint's refusals.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CALLBACK } from '../factories.ts';
import { DownAccess, EmptyCopyAccess } from '../access.ts';
import {
  allowedOver,
  authorizeQuery,
  authorizingApp,
  exchangeFields,
  posted,
  read,
  toCopy,
  tokenRequest,
  toolsWith,
} from '../authorizing.ts';

test('the protected resource names the copy as its authorization server, at the root and at the path of /mcp', async () => {
  const { fetch } = await authorizingApp();
  const document = {
    resource: 'http://127.0.0.1/mcp',
    authorization_servers: ['http://127.0.0.1'],
    scopes_supported: ['read', 'propose'],
    resource_name: 'Vikha',
  };
  assert.deepEqual(
    [
      await read(await fetch(toCopy('/.well-known/oauth-protected-resource/mcp'))),
      await read(await fetch(toCopy('/.well-known/oauth-protected-resource'))),
    ],
    [
      [200, document],
      [200, document],
    ],
  );
});

test('the authorization server offers the code flow with S256, refresh, registration and public clients only', async () => {
  const { fetch } = await authorizingApp();
  assert.deepEqual(await read(await fetch(toCopy('/.well-known/oauth-authorization-server'))), [
    200,
    {
      issuer: 'http://127.0.0.1',
      authorization_endpoint: 'http://127.0.0.1/mcp/authorize',
      token_endpoint: 'http://127.0.0.1/mcp/token',
      registration_endpoint: 'http://127.0.0.1/mcp/register',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['read', 'propose'],
    },
  ]);
});

test('a copy on its own domain, behind its proxy, is its issuer and its resource over HTTPS', async () => {
  const { fetch } = await authorizingApp({ hosts: ['vikha.acme.test'] });
  const answer = await fetch(
    new Request('http://vikha.acme.test/.well-known/oauth-protected-resource/mcp', {
      headers: { Host: 'vikha.acme.test' },
    }),
  );
  assert.deepEqual(await read(answer), [
    200,
    {
      resource: 'https://vikha.acme.test/mcp',
      authorization_servers: ['https://vikha.acme.test'],
      scopes_supported: ['read', 'propose'],
      resource_name: 'Vikha',
    },
  ]);
});

test('a client registers with its name and redirect URIs and is told it is a public client', async () => {
  const { fetch } = await authorizingApp();
  const answer = await fetch(
    posted('/mcp/register', {
      client_name: 'Acme Agent',
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: 'client_secret_post',
    }),
  );
  assert.deepEqual(await read(answer), [
    201,
    {
      client_id: 'client-1',
      client_name: 'Acme Agent',
      redirect_uris: [CALLBACK],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
  ]);
});

test('a client that registers without a name is shown by the default one', async () => {
  const { fetch } = await authorizingApp();
  assert.deepEqual(await read(await fetch(posted('/mcp/register', { redirect_uris: [CALLBACK] }))), [
    201,
    {
      client_id: 'client-1',
      client_name: 'An MCP client',
      redirect_uris: [CALLBACK],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
  ]);
});

test.each([
  [{ client_name: 'Acme Agent' }, 'invalid_client_metadata', 'Invalid input: expected array, received undefined'],
  [
    { redirect_uris: ['http://agent.acme.example/cb'] },
    'invalid_redirect_uri',
    'http://agent.acme.example/cb is neither HTTPS nor on the client’s own machine',
  ],
  [{ redirect_uris: [] }, 'invalid_redirect_uri', 'Between 1 and 10 redirect URIs'],
])('a registration of %j is refused with 400 and why', async (body, error, description) => {
  const { fetch, store } = await authorizingApp();
  const answer = await read(await fetch(posted('/mcp/register', body)));
  assert.deepEqual([answer, store.clients.size], [[400, { error, error_description: description }], 0]);
});

test('a registration that is no JSON is refused with 400 and why', async () => {
  const { fetch } = await authorizingApp();
  const request = toCopy('/mcp/register', {
    method: 'POST',
    body: '{',
    headers: { 'Content-Type': 'application/json', 'Content-Length': '1' },
  });
  assert.deepEqual(await read(await fetch(request)), [
    400,
    {
      error: 'invalid_client_metadata',
      error_description: "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
    },
  ]);
});

test.each([
  [{ code_verifier: `${'d'.repeat(43)}-verifier` }, 400, 'invalid_grant', 'The PKCE verifier does not match'],
  [{ code: 'secret-9' }, 400, 'invalid_grant', 'The code is unknown'],
  [{ client_id: 'client-9' }, 401, 'invalid_client', 'This client is not registered with the copy'],
  [{ grant_type: 'password' }, 400, 'unsupported_grant_type', 'Only authorization_code and refresh_token are offered'],
  [{ resource: 'https://other.acme.example/mcp' }, 400, 'invalid_target', 'Another resource'],
])('an exchange with %j is answered %i %s', async (over, status, error, description) => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'read');
  assert.deepEqual(await read(await fetch(tokenRequest(exchangeFields(over)))), [
    status,
    { error, error_description: description },
  ]);
});

test('a token request that is no form, or is empty, is refused as invalid', async () => {
  const { fetch } = await authorizingApp();
  const json = toCopy('/mcp/token', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } });
  const empty = toCopy('/mcp/token', {
    method: 'POST',
    body: '',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const refusal = [400, { error: 'invalid_request', error_description: 'A form body of at most 16 KB is expected' }];
  assert.deepEqual([await read(await fetch(json)), await read(await fetch(empty))], [refusal, refusal]);
});

/** An exchange of the first code padded with a field `pad` to this many bytes in all. */
function paddedTo(bytes: number): Record<string, string> {
  const base = new URLSearchParams(exchangeFields()).toString().length + '&pad='.length;
  return exchangeFields({ pad: 'x'.repeat(bytes - base) });
}

test('a token request of 16 KB is read; a byte more is refused as invalid', async () => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'propose');
  const statuses = [
    (await fetch(tokenRequest(paddedTo(16 * 1024 + 1)))).status,
    (await fetch(tokenRequest(paddedTo(16 * 1024)))).status,
  ];
  assert.deepEqual(statuses, [400, 200]);
});

/** A token request of 40 parts of 1 KB as a stream, with these headers beside its type, and how many parts were taken. */
function streamed(headers: Readonly<Record<string, string>> = {}): { request: Request; taken: () => number } {
  let parts = 0;
  const pull = (controller: ReadableStreamDefaultController<Uint8Array>): void => {
    parts += 1;
    controller.enqueue(new Uint8Array(1024).fill(0x78));
    if (parts === 40) controller.close();
  };
  const type = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const body = new ReadableStream({ pull }, { highWaterMark: 0 });
  const request = new Request('http://127.0.0.1/mcp/token', {
    ...{ method: 'POST', body, duplex: 'half' },
    headers: { Host: '127.0.0.1', ...type, ...headers },
  });
  return { request, taken: () => parts };
}

test('a token request that says no length is read no further than 16 KB, one that says more not at all', async () => {
  const { fetch } = await authorizingApp();
  const [unsaid, said] = [streamed(), streamed({ 'Content-Length': '40960' })];
  const answers = [await read(await fetch(unsaid.request)), await read(await fetch(said.request))];
  const refusal = [400, { error: 'invalid_request', error_description: 'A form body of at most 16 KB is expected' }];
  assert.deepEqual([answers, unsaid.taken(), said.taken()], [[refusal, refusal], 17, 0]);
});

test('a registration of 16 KB is kept; a byte more is refused, and nothing is kept', async () => {
  const { fetch, store } = await authorizingApp();
  const sent = { client_name: 'Acme Agent', redirect_uris: [CALLBACK], pad: '' };
  const pad = (bytes: number): string => 'x'.repeat(bytes - JSON.stringify(sent).length);
  const over = await fetch(posted('/mcp/register', { ...sent, pad: pad(16 * 1024 + 1) }));
  const before = store.clients.size;
  const whole = await fetch(posted('/mcp/register', { ...sent, pad: pad(16 * 1024) }));
  assert.deepEqual([over.status, before, whole.status, store.clients.size], [400, 0, 201, 1]);
});

test('a form with its charset is read; a form body sent without saying it is a form is not', async () => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'propose');
  const body = new TextEncoder().encode(new URLSearchParams(exchangeFields()).toString());
  const unsaid = toCopy('/mcp/token', { method: 'POST', body });
  const said = tokenRequest(exchangeFields());
  said.headers.set('Content-Type', 'application/x-www-form-urlencoded; charset=utf-8');
  assert.deepEqual([(await fetch(unsaid)).status, (await fetch(said)).status], [400, 200]);
});

test('with the database down, every step of the sign-in and a token at /mcp is answered the server’s own reported 500, never a refusal', async () => {
  const { fetch } = await authorizingApp({ store: new DownAccess() });
  const requests = [
    posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }),
    toCopy(`/mcp/authorize?${authorizeQuery()}`),
    posted('/mcp/consent', { request: authorizeQuery(), answer: 'cancel' }),
    tokenRequest(exchangeFields()),
    toolsWith('secret-2'),
  ];
  const answers = await Promise.all(
    requests.map(async (request) => {
      const answer = await fetch(request);
      return [answer.status, (await answer.text()).includes('Something went wrong on the server')];
    }),
  );
  assert.deepEqual(
    answers,
    Array.from({ length: 5 }, () => [500, true]),
  );
});

test('a client registering with a copy that holds no workspace is refused with why, not a failure', async () => {
  const { fetch } = await authorizingApp({ store: new EmptyCopyAccess() });
  const answer = await fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  assert.deepEqual(await read(answer), [
    400,
    {
      error: 'invalid_request',
      error_description: 'This copy holds no workspace yet: sign in to make one, then do this again',
    },
  ]);
});
