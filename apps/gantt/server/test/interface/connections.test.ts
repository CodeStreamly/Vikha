// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes Settings → Connections calls: the connected clients listed, given other rights and disconnected, and
 * what each change means for the client's next call to `/mcp`.
 *
 * @remarks
 * The Acme Agent is `client-1`, its grant `client-2`, its access token `secret-2`; the clock stands at 1 800 000 000,
 * 15 Jan 2027 08:00 UTC.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Fetch } from '../agent.ts';
import {
  allowedOver,
  authorizeQuery,
  authorizingApp,
  callWith,
  exchangeFields,
  isErrorOf,
  posted,
  read,
  readCall,
  toCopy,
  tokenRequest,
} from '../authorizing.ts';
import { CALLBACK, makeAgentCost } from '../factories.ts';
import { Connections } from '../../src/application/connections.ts';
import type { Connection } from '../../src/domain/access.ts';
import { makeAccess } from '../access.ts';
import { ask, folder, KeptReports, running, services } from '../serving.ts';

/** Connections whose store has gone: listing them fails as a lost table would. */
class BrokenConnections extends Connections {
  override list(): Promise<Connection[]> {
    return Promise.reject(new Error('the grants table is gone'));
  }
}

/** The app with the Acme Agent allowed to read, its first tokens taken. */
async function connectedApp(): Promise<Fetch> {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'read');
  await fetch(tokenRequest(exchangeFields()));
  return fetch;
}

/** A request with a JSON body, or none, to a connection's route. */
function toConnection(method: string, grant: string, value?: unknown): Request {
  if (value === undefined) return toCopy(`/api/connections/${grant}`, { method });
  const body = JSON.stringify(value);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': String(body.length) };
  return toCopy(`/api/connections/${grant}`, { method, body, headers });
}

/** The Acme Agent as the list shows it, never used: allowed on a copy without sign-in, so by nobody (the owner's access). */
const LISTED = {
  ...{ id: 'client-2', name: 'Acme Agent', connectedAt: '2027-01-15T08:00:00.000Z', lastUsedAt: null },
  allowedBy: null,
};

test('the connected clients are listed with their name, when they were connected and last used, and their rights', async () => {
  const fetch = await connectedApp();
  assert.deepEqual(await read(await fetch(toCopy('/api/connections'))), [
    200,
    { clients: [{ ...LISTED, rights: 'read' }] },
  ]);
});

test('AC1: a client is listed by the name it registered with, whatever it is', async () => {
  const { fetch } = await authorizingApp();
  await fetch(posted('/mcp/register', { client_name: '<b>Lumen</b> Agent', redirect_uris: [CALLBACK] }));
  await fetch(posted('/mcp/consent', { request: authorizeQuery(), answer: 'allow', rights: 'read' }));
  await fetch(tokenRequest(exchangeFields()));
  assert.deepEqual(await read(await fetch(toCopy('/api/connections'))), [
    200,
    { clients: [{ ...LISTED, name: '<b>Lumen</b> Agent', rights: 'read' }] },
  ]);
});

test('AC1: a client whose name is over 200 characters is not registered', async () => {
  const { fetch } = await authorizingApp();
  const named = (length: number): Promise<Response> =>
    fetch(posted('/mcp/register', { client_name: 'a'.repeat(length), redirect_uris: [CALLBACK] }));
  assert.deepEqual([(await named(200)).status, (await named(201)).status], [201, 400]);
});

test('a client given the right to propose records through /mcp with the token it already has, and shows when it last did', async () => {
  const fetch = await connectedApp();
  const changed = await read(await fetch(toConnection('PUT', 'client-2', { rights: 'propose' })));
  const [, recorded] = await readCall(await fetch(callWith('secret-2', 'record_cost', makeAgentCost())));
  const listed = await read(await fetch(toCopy('/api/connections')));
  const used = { ...LISTED, rights: 'propose', lastUsedAt: '2027-01-15T08:00:00.000Z' };
  assert.deepEqual(
    [changed, isErrorOf(recorded), listed],
    [[200, { clients: [{ ...LISTED, rights: 'propose' }] }], undefined, [200, { clients: [used] }]],
  );
});

test('a disconnected client leaves the list and its token is refused at /mcp at once', async () => {
  const fetch = await connectedApp();
  const removed = await read(await fetch(toConnection('DELETE', 'client-2')));
  assert.deepEqual([removed, (await fetch(callWith('secret-2', 'read_plan'))).status], [[200, { clients: [] }], 401]);
});

test('AC4: an unknown client is answered 404 with a reason a person reads, and rights that are no right 400', async () => {
  const fetch = await connectedApp();
  assert.deepEqual(
    [
      await read(await fetch(toConnection('PUT', 'client-9', { rights: 'propose' }))),
      await read(await fetch(toConnection('DELETE', 'client-9'))),
      await read(await fetch(toConnection('PUT', 'client-2', { rights: 'admin' }))),
    ],
    [
      [404, { error: 'This client is not connected any more' }],
      [404, { error: 'This client is not connected any more' }],
      [
        400,
        {
          error:
            'not a change of rights the chart sends: ✖ Invalid option: expected one of "read"|"propose" → at rights',
        },
      ],
    ],
  );
});

test('a list that cannot be read is answered 500 and reported, never as an empty list', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const broken = { ...(await services(root, reporter)), connections: new BrokenConnections(makeAccess().store) };
  const answer = await running(broken, root, (url) => ask(`${url}/api/connections`));
  assert.deepEqual(
    [answer.status, reporter.reports.map(([error]) => String(error))],
    [500, ['Error: the grants table is gone']],
  );
});
