// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every route the copy registers, asked by somebody not signed in: which of them answer, and that all the others ask to
 * sign in first.
 *
 * @remarks
 * The routes are read from the app itself, so one added later is asked too: it is closed, or it stands in the list here.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import { CountingSecrets } from '../access.ts';
import { toCopy } from '../authorizing.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MemoryIdentities, teamDoor } from '../signingIn.ts';

/**
 * What answers with no session: the pages and the way in, who is signed in, the switcher's list, what an invitation
 * opens, and the documents and the registration of an AI client, which has a token of its own, and the link it is given
 * to a file, which has a secret of its own.
 */
const OPEN = [
  'GET /*',
  'GET /.well-known/oauth-authorization-server',
  'GET /.well-known/oauth-protected-resource',
  'GET /.well-known/oauth-protected-resource/mcp',
  'GET /api/session',
  'GET /api/workspaces',
  'GET /auth/back',
  'GET /auth/start/:way{[a-z_]{1,32}}',
  'GET /connect',
  'GET /health',
  'GET /invite',
  'GET /mcp/authorize',
  'GET /mcp/copy',
  'GET /workspace/delete',
  'POST /api/invitations/read',
  'POST /api/who',
  'POST /mcp/register',
  'POST /mcp/token',
  'PUT /api/session',
];

/** A copy with sign-in set up: its routes as `METHOD path`, each once, and what it answers one asked with no session. */
async function openCopy(): Promise<{
  readonly routes: readonly string[];
  readonly answer: (route: string) => Promise<string>;
}> {
  const root = folder();
  const served = await services(root, new KeptReports());
  const signIn = new SignInService(new MemoryIdentities(), new CountingSecrets(), teamDoor(served.workspace));
  const app = makeApp({ ...served, signIn }, { static: root, hosts: new Set() });
  const routes = app.routes.filter(({ method }) => method !== 'ALL').map(({ method, path }) => `${method} ${path}`);
  return {
    routes: [...new Set(routes)].sort(),
    answer: async (route) => {
      const [method = '', path = ''] = route.split(' ');
      const asked = path.replaceAll(/:\w+(?:\{(?:[^{}]|\{[^{}]*\})*\})?/gu, 'a1').replace('*', 'index.html');
      const body = method === 'GET' ? {} : { body: '{}', headers: { 'Content-Type': 'application/json' } };
      const said = await app.fetch(toCopy(asked, { method, ...body }));
      return `${String(said.status)} ${await said.text()}`;
    },
  };
}

test('of all the routes of the copy these alone answer somebody not signed in', async () => {
  const { routes, answer } = await openCopy();
  const answers = await Promise.all(routes.map(async (route) => ({ route, said: await answer(route) })));
  const open = answers.filter(({ said }) => said !== '401 {"error":"Sign in first"}');
  assert.deepEqual(
    open.map(({ route }) => route),
    OPEN,
  );
});
