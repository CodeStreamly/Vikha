// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitation's page: the token taken out of the address before anything is asked, SignIn for somebody with no
 * account here, InvitePage for somebody signed in, and where each of its buttons leads.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps } from '../../../../design-system/index.d.ts';
import { InvitationRefusedError } from '../../../src/application/invitation.ts';
import type { PageSession } from '../../../src/application/session.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { mountInvitation, type InvitePageProps } from '../../../src/presentation/invitation.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeInvitations } from '../../inviting.ts';
import { keptProps, makeAddress, makeSeen, mountedWith } from '../../mounting.ts';
import { CANCELLED, makePress, makeRefusal, makeSignedInPerson, makeWorkspaceRow } from '../../signingIn.ts';

/** Nobody signed in to a copy that offers Google. */
const SIGNED_OUT: PageSession = { person: null, ways: ['google'], names: [] };

/** Omar signed in with the invited address, and in no workspace at the address. */
const OMAR: PageSession = { ...SIGNED_OUT, person: makeSignedInPerson({ name: 'Omar', email: makeEmail('omar') }) };

/** Somebody signed in who is not in the workspace at the address, with this account; null: by a name. */
function makeOutsider(email: string | null): PageSession {
  return { ...SIGNED_OUT, outsider: { email, why: 'You are not in this workspace' } };
}

/** How the page is opened: its query and fragment, the server's invitations, and the person's workspaces. */
interface Opening {
  readonly search?: string;
  readonly hash?: string;
  readonly fake?: ReturnType<typeof fakeInvitations>;
  readonly rows?: readonly WorkspaceRow[];
}

/** The page opened: each screen's props at each draw, and every step of the window and the server, in order. */
async function opened(session: PageSession, opening: Opening = {}) {
  const { search = '', hash = '#token-1', fake = fakeInvitations(), rows = [makeWorkspaceRow()] } = opening;
  const [seen, invited, heard] = [makeSeen<SignInProps>(), [] as InvitePageProps[], [] as (() => void)[]];
  const { steps } = fake;
  const address = makeAddress(steps, { pathname: '/invite', search, hash });
  const screens = { SignIn: keptProps('SignIn', seen.props), InvitePage: keptProps('InvitePage', invited) };
  const window = {
    ...mountedWith(seen, screens),
    ...address,
    addEventListener: (type: string, listener: () => void) => {
      steps.push(`hear ${type}`);
      heard.push(listener);
    },
  };
  const source = {
    list: () => {
      steps.push('list the workspaces');
      return Promise.resolve(rows);
    },
  };
  await mountInvitation(window, session, { server: fake.server, reporter: reporter(), source });
  return { ...seen, signIn: seen.props, invited, steps, heard };
}

/** Where a press of this button leads. */
async function ledBy(
  session: PageSession,
  button: 'onOther' | 'onHome',
  opening: Opening = {},
): Promise<string | undefined> {
  const { invited, steps } = await opened(session, opening);
  invited[0]?.[button]();
  return steps.at(-1);
}

void test('the token leaves the address before the server is asked, and SignIn shows what the link opens', async () => {
  const { signIn, invited, steps } = await opened(SIGNED_OUT);
  assert.deepEqual([steps, invited], [['hear hashchange', 'rewrite /invite', 'read token-1'], []]);
  const acme = { name: 'Acme', logo: null, accent: null };
  assert.deepEqual(
    [signIn.length, signIn[0]?.invite, signIn[0]?.error, signIn[0]?.ways?.map((way) => way.id)],
    [1, { workspace: acme, role: 'member', by: 'Dana', email: 'omar@acme.example' }, null, ['google']],
  );
});

void test('another link opened over the page is read anew', async () => {
  const { steps, heard } = await opened(SIGNED_OUT);
  for (const listener of heard) listener();
  assert.equal(steps.at(-1), 'reload');
});

void test('signing in from the invitation starts on its page, so it is what lets the person in', async () => {
  const { signIn, steps } = await opened(SIGNED_OUT);
  await signIn[0]?.ways?.find((way) => way.id === 'google')?.onStart(makePress());
  assert.equal(steps.at(-1), 'go /auth/start/google?page=%2Finvite');
});

void test('whoever entered by a name signs in with the account the invitation is for, here or at the workspace’s address', async () => {
  const byName = { ...OMAR, person: makeSignedInPerson({ email: null }) };
  const pages = [await opened(byName), await opened(makeOutsider(null))];
  assert.deepEqual(
    pages.map(({ signIn, invited }) => [signIn[0]?.invite?.email, invited.length]),
    Array.from({ length: 2 }, () => [makeEmail('omar'), 0]),
  );
});

void test('AC1: Omar, signed in, sees who invites him where and as whom, joins and is on his first visit', async () => {
  const { signIn, invited, steps, attributes } = await opened(OMAR);
  const { invite, account, problem } = invited[0] ?? {};
  const acme = { workspace: { name: 'Acme', logo: null, accent: null }, role: 'member', by: 'Dana' };
  assert.deepEqual([invite, account, problem], [acme, { name: 'Omar', email: makeEmail('omar') }, undefined]);
  await invited[0]?.onJoin();
  assert.deepEqual([steps.slice(-2), invited.length, signIn], [['accept', 'go /?new=person'], 1, []]);
  assert.deepEqual(attributes, ['lang=ru', 'data-theme=light']);
});

void test('AC1: at the workspace’s own address, where he is not in yet, Omar joins with the account he is signed in with', async () => {
  const { invited } = await opened(makeOutsider(makeEmail('omar')));
  assert.deepEqual(
    [invited[0]?.invite?.workspace.name, invited[0]?.account],
    ['Acme', { name: null, email: makeEmail('omar') }],
  );
});

void test('AC2: another account signs in from the same screen, and ends on the invitation', async () => {
  assert.equal(await ledBy(OMAR, 'onOther'), 'go /auth/start/google?page=%2Finvite');
});

void test('AC3: a link used while Omar was looking says so in place of the invitation', async () => {
  const fake = fakeInvitations({ accept: new InvitationRefusedError('It was used', 'used') });
  const { invited, steps } = await opened(OMAR, { fake });
  await invited[0]?.onJoin();
  assert.deepEqual(
    [invited[1]?.problem, invited[1]?.message, invited[1]?.invite, steps.at(-1)],
    ['used', null, undefined, 'accept'],
  );
});

void test('AC1: a join that failed is said beside the invitation, which stays', async () => {
  const { invited } = await opened(OMAR, { fake: fakeInvitations({ accept: new Error('HTTP 500') }) });
  await assert.rejects(Promise.resolve(invited[0]?.onJoin()), { message: 'HTTP 500' });
  assert.equal(invited.length, 1);
});

void test('AC3: back from a sign-in with another address, its reason and account are told once, out of the address', async () => {
  const search = `?signIn=It%20is%20for%20another&reason=otherAddress&account=${encodeURIComponent(makeEmail('lina'))}`;
  const { invited, signIn, steps } = await opened(SIGNED_OUT, { search, hash: '' });
  const { problem, account, home } = invited[0] ?? {};
  assert.deepEqual([problem, account, home], ['otherAddress', { name: null, email: makeEmail('lina') }, null]);
  assert.deepEqual([signIn, steps], [[], ['hear hashchange', 'rewrite /invite']]);
});

void test('a sign-in that failed on its own shows its reason beside the invitation the browser keeps', async () => {
  const { signIn, steps } = await opened(SIGNED_OUT, { search: `?${CANCELLED}`, hash: '' });
  assert.deepEqual(
    [signIn[0]?.error, signIn[0]?.invite?.workspace.name, steps.at(-1)],
    [makeRefusal(), 'Acme', 'read the one kept'],
  );
});

void test('the page loaded again with nothing in its address reads the invitation the browser keeps', async () => {
  const { steps } = await opened(SIGNED_OUT, { hash: '' });
  assert.equal(steps.at(-1), 'read the one kept');
});

void test('what the sign-in server puts after the page of a sign-in that failed is no link’s token', async () => {
  const hash = '#error=access_denied&error_description=Cancelled&sb=';
  const { signIn, steps } = await opened(SIGNED_OUT, { search: `?${CANCELLED}`, hash });
  assert.deepEqual([signIn[0]?.error, steps.at(-1)], [makeRefusal(), 'read the one kept']);
});

void test('AC4: a dead link leads somebody signed in back to their own workspace, at its address where it has one', async () => {
  const fake = fakeInvitations({ read: new InvitationRefusedError('It ran out', 'expired') });
  const lumen = makeWorkspaceRow({ name: 'Lumen Works', current: false, url: 'https://lumen.vikha.local' });
  const { invited } = await opened(OMAR, { fake });
  assert.deepEqual([invited[0]?.problem, invited[0]?.home?.name], ['expired', 'Acme']);
  assert.deepEqual(
    [
      await ledBy(OMAR, 'onHome', { fake }),
      await ledBy(makeOutsider(makeEmail('omar')), 'onHome', { fake, rows: [lumen] }),
    ],
    ['go /', 'go https://lumen.vikha.local'],
  );
});

void test('AC3: a dead link says why to somebody signed out too, and leads to the sign-in', async () => {
  const fake = fakeInvitations({ read: new InvitationRefusedError('Not one of this copy', 'unknown') });
  const { invited, steps } = await opened(SIGNED_OUT, { fake });
  const { problem, account, home } = invited[0] ?? {};
  invited[0]?.onHome();
  assert.deepEqual([problem, account, home, steps.at(-1)], ['unknown', null, null, 'go /']);
});

void test('a page without #root is refused before anything is asked', async () => {
  const [seen, fake] = [makeSeen<SignInProps>(), fakeInvitations()];
  const screens = { SignIn: keptProps('SignIn', seen.props), InvitePage: keptProps<InvitePageProps>('InvitePage', []) };
  const { location, history } = makeAddress(fake.steps, { pathname: '/invite', search: '' });
  const bare = { ...mountedWith(seen, screens, { hasRoot: false }), location, history, addEventListener: () => 0 };
  const deps = { server: fake.server, reporter: reporter(), source: { list: () => Promise.resolve([]) } };
  await assert.rejects(mountInvitation(bare, SIGNED_OUT, deps), /The page has no #root/u);
  assert.deepEqual(fake.steps, []);
});
