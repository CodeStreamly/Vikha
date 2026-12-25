// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * AI clients where workspaces have addresses (#385): a credential works at its own workspace's address and at the
 * copy's own, never at another workspace's; at an address the consent window offers that workspace alone; and
 * Settings → Connections is told the copy's own wherever it is opened.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { makeAccess } from '../access.ts';
import { KEY } from '../agent.ts';
import { authorizeQuery } from '../authorizing.ts';
import { CALLBACK } from '../factories.ts';
import { ACME, enterAt, HOME, hostBrowser, HostBrowser, QUILLBROOK, said } from '../hostBrowser.ts';
import { MemoryAgentKeys } from '../serving.ts';
import { switcherApp } from '../switcherApp.ts';

/** The hosts of a copy that gives its workspaces addresses. */
const HOSTS = ['vikha.local', '*.vikha.local'];

/** The status and the challenge a `tools/list` call with Acme's key gets at this address. */
async function listedAt(
  app: { fetch(request: Request): Response | Promise<Response> },
  origin: string,
): Promise<readonly [number, boolean]> {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
  const headers = {
    ...{ Host: new URL(origin).host, Authorization: `Bearer ${KEY}`, 'Content-Length': String(body.length) },
    ...{ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
  };
  const answer = await app.fetch(new Request(`${origin}/mcp`, { method: 'POST', body, headers }));
  return [answer.status, answer.headers.get('WWW-Authenticate')?.includes('of another workspace') ?? false];
}

test('AC4, AC6: a workspace’s key works at its address and the copy’s own, and is refused at another workspace’s', async () => {
  const agentKeys = new MemoryAgentKeys();
  await agentKeys.keep(keyDigest(KEY));
  const { app } = await switcherApp({ agentKeys }, { hosts: HOSTS });
  const answers: (readonly [number, boolean])[] = [];
  for (const origin of [HOME, ACME, QUILLBROOK]) answers.push(await listedAt(app, origin));
  assert.deepEqual(answers, [
    [200, false],
    [200, false],
    [401, true],
  ]);
});

test('#709: at a workspace’s address the connected clients come with the copy’s own; elsewhere the page is at it', async () => {
  const { app } = await switcherApp({}, { hosts: HOSTS });
  const browser = new HostBrowser(app);
  const answers: unknown[] = [];
  for (const origin of [HOME, ACME, `${ACME}:8443`, 'http://127.0.0.1:63200']) {
    await enterAt(browser, origin);
    answers.push((await browser.ask(`${origin}/api/connections`)).body);
  }
  const clients: unknown[] = [];
  assert.deepEqual(answers, [{ clients }, { clients, home: HOME }, { clients, home: `${HOME}:8443` }, { clients }]);
});

test('#709: a copy that gives no workspace an address names none with its clients', async () => {
  const browser = await hostBrowser({}, { hosts: ['vikha.local'] });
  await enterAt(browser, HOME);
  assert.deepEqual((await browser.ask(`${HOME}/api/connections`)).body, { clients: [] });
});

test('AC1: a client asking at a workspace’s address is allowed in that workspace alone, at the copy’s own in any of them', async () => {
  const { access, tokens, connections } = makeAccess();
  const { app } = await switcherApp({ access, tokens, connections }, { hosts: HOSTS });
  const browser = new HostBrowser(app);
  await enterAt(browser, HOME);
  const client = { client_name: 'Acme Agent', redirect_uris: [CALLBACK] };
  await browser.ask(`${HOME}/mcp/register`, { method: 'POST', body: client });
  const offered: string[][] = [];
  for (const origin of [HOME, QUILLBROOK]) {
    const answer = await browser.ask(`${origin}/mcp/consent?${authorizeQuery({ resource: `${origin}/mcp` })}`);
    offered.push(said(answer).workspaces.map(({ name }) => name));
  }
  assert.deepEqual(offered, [['Acme', 'Quillbrook'], ['Quillbrook']]);
});
