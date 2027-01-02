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
  type Reach,
} from '../../src/interface/agentReach.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import { connected, CountingSecrets, makeAccess, makeCodePlace } from '../access.ts';
import { makeAuthorizationAsk, makeRegistration, makeTokenAsk, RESOURCE } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { BY_ITSELF, NoLongerInError } from '../../src/application/author.ts';
import { SignInService } from '../../src/application/signIn.ts';
import type { PlanGround } from '../../src/domain/rights.ts';
import type { Services } from '../../src/interface/services.ts';
import { endIn } from '../lettingIn.ts';
import type { MemoryAccess } from '../memoryAccess.ts';
import { makeEmptyPlan } from '../planning.ts';
import { MemoryIdentities, teamDoor } from '../signingIn.ts';

test('a token called at a workspace’s own address is within that one alone, at the copy’s own within any', async () => {
  const served = await services(folder(), new KeptReports());
  const opened: OpenedWorkspace = {
    services: served,
    reach: { ...BY_ITSELF, person: null },
    rights: 'read',
    ...{ grant: null, through: { grant: null, key: 'sha:1' } },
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

/** A client let in by nobody named to record in the copy's workspace and in another: the copy, its clients' store, and its reach there. */
async function recordingInTwo(): Promise<readonly [Services, MemoryAccess, Reach]> {
  const places = ['workspace-1', 'quill-1'].map((workspace) => makeCodePlace({ workspace, rights: 'propose' }));
  const { access, tokens, connections, store } = await connected(places);
  const own = { ...(await services(folder(), new KeptReports())), access, tokens, connections };
  const [opened] = await openedBy(oneWorkspace(own), tokenPrincipal('sha:secret-2'));
  assert.ok(opened !== undefined);
  return [own, store, opened.reach];
}

/** What a save of a client is told that no place in the workspace is left to. */
const NOT_LET_IN =
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again';

test('AC2: a client that is let out of one of its workspaces saves no more in that one', async () => {
  const [, store, { heldStill }] = await recordingInTwo();
  const ground = (): Promise<PlanGround> => Promise.resolve(makeEmptyPlan());
  await heldStill(ground);
  endIn(store, 'workspace-1');
  await assert.rejects(heldStill(ground), new NoLongerInError(NOT_LET_IN));
});

test('AC2: a client let in by nobody named saves no more once people sign in to the copy', async () => {
  const [own, , { heldStill }] = await recordingInTwo();
  Object.assign(own, {
    signIn: new SignInService(new MemoryIdentities(), new CountingSecrets(), teamDoor(own.workspace)),
  });
  await assert.rejects(
    heldStill(() => Promise.resolve(makeEmptyPlan())),
    new NoLongerInError(NOT_LET_IN),
  );
});
