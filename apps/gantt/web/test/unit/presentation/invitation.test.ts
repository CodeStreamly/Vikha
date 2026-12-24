// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitation's page: the token taken out of the address before anything is asked, SignIn drawn with what the link
 * opens, joining for the person signed in already, and every refusal shown.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps } from '../../../../design-system/index.d.ts';
import { InvitationRefusedError } from '../../../src/application/invitation.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { mountInvitation } from '../../../src/presentation/invitation.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeInvitations } from '../../inviting.ts';
import { keptProps, makeAddress, makeSeen, mountedWith } from '../../mounting.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** Nobody signed in to a copy that offers Google. */
const SIGNED_OUT: PageSession = { person: null, ways: ['google'], names: [] };

/** Omar signed in with the invited address. */
const OMAR: PageSession = { ...SIGNED_OUT, person: makeSignedInPerson({ email: makeEmail('omar') }) };

/** The page's address after `/invite`: its query and its fragment. */
interface Arrived {
  readonly search?: string;
  readonly hash?: string;
}

/** The page opened: SignIn's props at each draw, and every step of the window and the server, in order. */
async function opened(session: PageSession, fake = fakeInvitations(), arrived: Arrived = { hash: '#token-1' }) {
  const seen = makeSeen<SignInProps>();
  const { steps } = fake;
  const heard: (() => void)[] = [];
  const address = makeAddress(steps, { pathname: '/invite', search: arrived.search ?? '' });
  const window = {
    ...mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }),
    ...address,
    location: { ...address.location, hash: arrived.hash ?? '' },
    addEventListener: (type: string, listener: () => void) => {
      steps.push(`hear ${type}`);
      heard.push(listener);
    },
  };
  await mountInvitation(window, session, { server: fake.server, reporter: reporter() });
  return { props: seen.props, steps, heard };
}

/** Press SignIn's Google button. */
async function pressGoogle(props: SignInProps | undefined): Promise<void> {
  const google = props?.ways?.find((way) => way.id === 'google');
  await google?.onStart();
}

void test('AC2: the token leaves the address before the server is asked, and SignIn shows what the link opens', async () => {
  const { props, steps } = await opened(SIGNED_OUT);
  assert.deepEqual(steps, ['hear hashchange', 'rewrite /invite', 'read token-1']);
  const acme = { name: 'Acme', logo: null, accent: null };
  assert.deepEqual(
    [props.length, props[0]?.invite, props[0]?.error, props[0]?.ways?.map((way) => way.id), props[0]?.workspaces],
    [1, { workspace: acme, role: 'member', by: 'Dana', email: 'omar@acme.example' }, null, ['google'], undefined],
  );
});

void test('AC2: another link opened over the page is read anew', async () => {
  const { steps, heard } = await opened(SIGNED_OUT);
  for (const listener of heard) listener();
  assert.equal(steps.at(-1), 'reload');
});

void test('AC3: signing in from the invitation starts on its page, so it is what lets the person in', async () => {
  const { props, steps } = await opened(SIGNED_OUT);
  await pressGoogle(props[0]);
  assert.equal(steps.at(-1), 'go /auth/start/google?page=%2Finvite');
});

void test('AC3: Omar, signed in already, picks Acme among those he is invited to, joins once and is on his first visit', async () => {
  const { props, steps } = await opened(OMAR);
  assert.deepEqual(
    [props[0]?.workspaces, props[0]?.invite],
    [[{ id: 'invited', name: 'Acme', logo: null, email: 'omar@acme.example', role: 'member' }], undefined],
  );
  void props[0]?.onPick?.('invited');
  void props[0]?.onPick?.('invited');
  await new Promise(setImmediate);
  assert.deepEqual(steps.slice(3), ['accept', 'go /?new=person']);
});

void test('AC4: Omar told the link was used meanwhile sees the reason, and signs in to the copy itself', async () => {
  const used = new InvitationRefusedError('This invitation was used already', true);
  const { props, steps } = await opened(OMAR, fakeInvitations({ accept: used }));
  void props[0]?.onPick?.('invited');
  await new Promise(setImmediate);
  await pressGoogle(props[1]);
  assert.deepEqual(
    [props[1]?.error, props[1]?.invite, props[1]?.workspaces, steps.at(-1)],
    ['This invitation was used already', null, undefined, 'go /auth/start/google'],
  );
});

void test('AC6: back from a refused sign-in, the reason shows once beside the invitation the browser keeps', async () => {
  const search = '?signIn=This%20invitation%20is%20for%20another%20address&reason=address';
  const { props, steps } = await opened(SIGNED_OUT, fakeInvitations(), { search });
  assert.deepEqual(steps, ['hear hashchange', 'rewrite /invite', 'read the one kept']);
  assert.deepEqual(
    [props[0]?.error, props[0]?.invite?.workspace.name],
    ['This invitation is for another address', 'Acme'],
  );
});

void test('AC5: a refused link on a copy that signs nobody in shows the reason and no way in', async () => {
  const read = new InvitationRefusedError('Not Found', true);
  const { props } = await opened({ person: null, ways: ['name'], names: [] }, fakeInvitations({ read }));
  assert.deepEqual([props[0]?.error, props[0]?.ways], ['Not Found', []]);
});

void test('a page without #root is refused before anything is asked', async () => {
  const window = mountedWith(
    makeSeen<SignInProps>(),
    { SignIn: keptProps<SignInProps>('SignIn', []) },
    { hasRoot: false },
  );
  const fake = fakeInvitations();
  const location = { ...{ pathname: '/invite', search: '', hash: '#token-1' }, assign: () => 0, reload: () => 0 };
  const bare = { ...window, location, history: { replaceState: () => 0 }, addEventListener: () => 0 };
  const mounting = mountInvitation(bare, SIGNED_OUT, { server: fake.server, reporter: reporter() });
  await assert.rejects(mounting, /The page has no #root/u);
  assert.deepEqual(fake.steps, []);
});
