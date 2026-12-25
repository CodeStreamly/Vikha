// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account new to a copy on its own machine (#379): it comes in, as a new name does, and makes its workspace itself
 * (#386).
 *
 * @remarks
 * A copy that answers a public name, and a workspace's own address, let nobody new in.
 *
 * Called without a socket, as the router answers. The copy is in memory (`test/naming.ts`), its first workspace Ola's;
 * the sign-in server too (`test/signingIn.ts`), Omar's account behind its `code-1`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { doorOf } from '../../src/application/signInDoor.ts';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { CountingSecrets } from '../access.ts';
import { makeEmail } from '../factories.ts';
import { HOME, hostBrowser, QUILLBROOK } from '../hostBrowser.ts';
import { demoMadeFor, enteredOwning, openNamedCopy } from '../naming.ts';
import { makeSignedIn, MemoryIdentities, NOBODY } from '../signingIn.ts';

/**
 * Where Omar's sign-in at an address of Ola's copy sent the browser, whose the copy's workspaces are, the sessions
 * ended.
 */
interface Came {
  readonly to: string | null;
  readonly owners: readonly unknown[];
  readonly ended: readonly string[];
}

/** What differs: the account, the address signed in at, the hosts the copy answers, a workspace Omar has already. */
interface Coming {
  readonly account?: Partial<SignedIn>;
  readonly origin?: string;
  readonly hosts?: readonly string[];
  readonly isKnown?: boolean;
}

/** Omar's address. */
const OMAR = makeEmail('omar');

/** Omar signs in at Ola's copy. */
async function omarComes({ account = {}, origin = HOME, hosts, isKnown = false }: Coming = {}): Promise<Came> {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  await enteredOwning(named, 'Ola');
  if (isKnown) await demoMadeFor(named, { id: 'person-1', email: OMAR, name: 'Omar' });
  const identities = new MemoryIdentities(makeSignedIn({ email: OMAR, name: 'Omar', ...account }));
  const belongs = (email: string): Promise<boolean> => named.workspaces.belongs(email);
  const door = doorOf(named.first.copy, { ...NOBODY, belongs });
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  const browser = await hostBrowser({ entry, signIn }, hosts === undefined ? {} : { hosts });
  await browser.ask(`${origin}/auth/start/google`);
  const { to } = await browser.ask(`${origin}/auth/back?code=code-1`);
  const { kept, beside } = named.first.store;
  return { to, owners: [kept, ...beside].map((one) => one?.settings.owner), ended: identities.ended };
}

/** The page told that Omar may not come in. */
const REFUSED = `/?signIn=${encodeURIComponent(`${OMAR} may not sign in to this copy; ask its owner to add you`)}`;

test('an account new to a copy on its own machine comes in, and no workspace is made for it', async () => {
  assert.deepEqual(await omarComes(), { to: '/', owners: [nameEmail('Ola')], ended: [] });
});

test('an account that has a workspace already comes into it, and no other is made', async () => {
  assert.deepEqual(await omarComes({ isKnown: true }), { to: '/', owners: [nameEmail('Ola'), OMAR], ended: [] });
});

test('a copy that answers a public name lets no new account in and makes nothing for it', async () => {
  const came = await omarComes({ hosts: ['vikha.local', 'vikha.acme.example'] });
  assert.deepEqual(came, { to: REFUSED, owners: [nameEmail('Ola')], ended: ['access-1'] });
});

test('a workspace’s own address lets no new account in and makes nothing for it', async () => {
  const came = await omarComes({ origin: QUILLBROOK });
  assert.deepEqual(came, { to: REFUSED, owners: [nameEmail('Ola')], ended: ['access-1'] });
});

test('an account whose address nobody vouches for gets no workspace, on its own machine too', async () => {
  const came = await omarComes({ account: { emailVerified: false } });
  const why = `This account does not prove that ${OMAR} is its own; confirm it there, or use another`;
  assert.deepEqual(came, {
    to: `/?signIn=${encodeURIComponent(why)}`,
    owners: [nameEmail('Ola')],
    ended: ['access-1'],
  });
});
