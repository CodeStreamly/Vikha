// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent let in by a person who had entered by a name, once their workspace is entered by its owner's account alone
 * (#768): the way in changed for people, and the agent goes on with that person's access.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { TokenService } from '../../src/application/tokens.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { openedBy, tokenPrincipal } from '../../src/interface/agentReach.ts';
import { openEntered } from '../entering.ts';
import { makeGrant, makeGrantPerson } from '../factories.ts';

test('an agent granted by a name works on in a workspace no name opens, with that person’s access', async () => {
  const { served } = await openEntered();
  const services = await served.of('workspace-1');
  assert.ok(services);
  const person = makeGrantPerson({ email: nameEmail('Omar') });
  const stillGood: TokenService['stillGood'] = (digest) =>
    Promise.resolve({ grant: makeGrant({ person }), expiresAt: 2_000_000_000, digest });
  const tokens: TokenService = Object.assign(Object.create(TokenService.prototype) as TokenService, { stillGood });
  const forCredential = (): Promise<typeof services> => Promise.resolve({ ...services, tokens });
  const opened = await openedBy({ ...served, forCredential }, tokenPrincipal('digest-1'));
  assert.deepEqual(
    opened.map(({ reach }) => reach.person?.email),
    [nameEmail('Omar')],
  );
});
