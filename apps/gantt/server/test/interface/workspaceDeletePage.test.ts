// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page where the owner deletes the workspace, at `/workspace/delete`: sent unframed from the page's folder where
 * sign-in is set up, said missing when the build holds none, and not there at all on a copy without sign-in.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MemoryIdentities } from '../signingIn.ts';

/** The page the page's folder holds in these tests. */
const PAGE = '<main id="delete"></main>';

/** `GET /workspace/delete` on a copy with sign-in set up or not, its folder holding the page or not. */
async function opened(over: { readonly isSignInSet: boolean; readonly hasPage: boolean }): Promise<Response> {
  const [root, memory] = [folder(), await openKeptCopy()];
  if (over.hasPage) writeFileSync(join(root, 'workspaceDelete.html'), PAGE);
  const signIn = over.isSignInSet
    ? new SignInService(new MemoryIdentities(), new CountingSecrets(), memory.copy)
    : null;
  const app = makeApp(
    { ...(await services(root, new KeptReports())), workspace: memory.copy, signIn },
    { static: root, hosts: new Set() },
  );
  return app.fetch(new Request('http://127.0.0.1/workspace/delete', { headers: { Host: '127.0.0.1' } }));
}

test('the delete page is sent as HTML that no other site may frame', async () => {
  const answer = await opened({ isSignInSet: true, hasPage: true });
  assert.deepEqual(
    [
      answer.status,
      answer.headers.get('Content-Type'),
      answer.headers.get('X-Frame-Options'),
      answer.headers.get('Content-Security-Policy'),
      await answer.text(),
    ],
    [200, 'text/html; charset=utf-8', 'DENY', "frame-ancestors 'none'", PAGE],
  );
});

test('a build without the delete page says so', async () => {
  const answer = await opened({ isSignInSet: true, hasPage: false });
  assert.deepEqual(
    [answer.status, await answer.json()],
    [404, { error: "This build holds no workspace's delete page" }],
  );
});

test('a copy without sign-in has no delete page', async () => {
  const answer = await opened({ isSignInSet: false, hasPage: true });
  assert.deepEqual([answer.status, await answer.json()], [404, { error: 'Not Found' }]);
});
