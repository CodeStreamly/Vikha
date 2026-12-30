// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a credential's principal lets its agent in: at a workspace's own address that one alone, at the copy's own any
 * its credential is of, and nowhere for a principal of no credential.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  isWithin,
  openedBy,
  principalIn,
  tokenPrincipal,
  type OpenedWorkspace,
} from '../../src/interface/agentReach.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import { makeAccess, makeCodePlace } from '../access.ts';
import { makeAuthorizationAsk, makeRegistration, makeTokenAsk, RESOURCE } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

test('a token called at a workspace’s own address is within that one alone, at the copy’s own within any', async () => {
  const served = await services(folder(), new KeptReports());
  const opened: OpenedWorkspace = {
    services: served,
    reach: { rights: OWNERS_RIGHTS, person: null },
    rights: 'read',
    grant: null,
  };
  const id = served.workspace.held()?.id ?? '';
  assert.deepEqual(
    [tokenPrincipal('sha:1', id), tokenPrincipal('sha:1', 'quill-1'), tokenPrincipal('sha:1'), null].map((principal) =>
      isWithin(principal, opened),
    ),
    [true, false, true, true],
  );
});

test('a principal opens the workspaces of its token whatever address it came at, and none when it is of no token', async () => {
  const { access, tokens, connections } = makeAccess();
  const own = { ...(await services(folder(), new KeptReports())), access, tokens, connections };
  const workspace = own.workspace.held()?.id ?? '';
  await access.register(makeRegistration());
  await access.allow(await access.check(makeAuthorizationAsk(), RESOURCE), [makeCodePlace({ workspace })]);
  await tokens.exchange(makeTokenAsk());
  const served = oneWorkspace(own);
  const opened = await Promise.all(
    [
      tokenPrincipal('sha:secret-2'),
      tokenPrincipal('sha:secret-2', workspace),
      'sha:secret-2',
      'x-token:sha:secret-2',
      null,
    ].map(async (principal) => (await openedBy(served, principal)).length),
  );
  assert.deepEqual(opened, [1, 1, 0, 0, 0]);
});

test('a credential with no principal on it is of none', () => {
  const verified = { token: 'secret-2', clientId: 'client-1', scopes: [] };
  assert.deepEqual(
    [
      undefined,
      verified,
      { ...verified, extra: { principal: 7 } },
      { ...verified, extra: { principal: 'token:1' } },
    ].map(principalIn),
    [null, null, null, 'token:1'],
  );
});

test('a token still good in a workspace the copy holds no more opens the others alone', async () => {
  const { access, tokens, connections } = makeAccess();
  const own = { ...(await services(folder(), new KeptReports())), access, tokens, connections };
  await access.register(makeRegistration());
  const places = ['workspace-1', 'quill-1'].map((workspace) => makeCodePlace({ workspace }));
  await access.allow(await access.check(makeAuthorizationAsk(), RESOURCE), places);
  await tokens.exchange(makeTokenAsk());
  const opened = await openedBy(oneWorkspace(own), tokenPrincipal('sha:secret-2'));
  assert.deepEqual(
    opened.map(({ grant }) => grant?.workspace),
    ['workspace-1'],
  );
});
