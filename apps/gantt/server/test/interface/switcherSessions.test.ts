// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switcher over HTTP with accounts signed in (#245): several accounts in one browser, a session renewed on the
 * way, and the lone session.
 *
 * @remarks
 * Called without a socket, as `test/interface/switcher.test.ts` is. The sign-in server is in memory: `access-1` is
 * Dana's until it is made to run out, `refresh-1` renews it once to `access-2`, and `access-9` is Omar's. Dana owns Acme
 * (`workspace-1`) and is a member of Quillbrook (`quill-1`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { SignInService } from '../../src/application/signIn.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { loneLines } from '../../src/interface/loneSession.ts';
import { enteringLines } from '../../src/interface/signIns.ts';
import type { Services } from '../../src/interface/services.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { answer } from '../http.ts';
import {
  answeredBy,
  makeAuthUser,
  makeGoogleAccount,
  makeSession,
  makeSignedIn,
  MemoryIdentities,
} from '../signingIn.ts';
import { browserOn, listed, makeListedRow } from '../switcherApp.ts';
import {
  keptCookie,
  makeEntered,
  makeKeptSignIn,
  makeMembership,
  type Answer,
  type Browser,
  type Sent,
} from '../switching.ts';

/** Dana's memberships: owner of Acme, member of Quillbrook. */
const DANA_IN = {
  [makeEmail()]: [
    makeMembership({ id: 'workspace-1' }),
    makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' }),
  ],
};

/** An account's sign-in kept in this slot with this session, and these workspaces entered with it. */
function makeAccount(slot: string, access: string, entered = [makeEntered()]): KeptSignIn {
  const way = { kind: 'account', session: makeSession({ access, refresh: 'refresh-1' }), email: makeEmail() } as const;
  return makeKeptSignIn({ slot, way, entered });
}

/** A browser on the app with sign-in over these identities, holding these cookies, each workspace served so. */
async function signedInBrowser(
  identities: MemoryIdentities,
  kept: Record<string, string>,
  served: Partial<Services> = {},
): Promise<Browser> {
  const { belonging, door } = await openKeptCopy();
  for (const name of ['dana', 'omar']) belonging.theirs.set(makeEmail(name), ['workspace-1']);
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  return browserOn({ signIn }, kept, { others: DANA_IN, served });
}

/** The slot Dana's account is kept in. */
const DANA_SLOT = 'a0123456789abcdef0123';

/** The request to switch to Quillbrook. */
const TO_QUILLBROOK = { method: 'PUT', path: '/api/session', body: { workspace: 'quill-1' } } as const;

/** The request to add the workspace Studio. */
const ADD_STUDIO = { method: 'POST', path: '/api/workspaces', body: { name: 'Studio' } } as const;

/** A browser holding these cookies, on a sign-in server where Dana's `access-1` is live or has run out. */
async function danaBrowser(kept: Record<string, string>, isLive: boolean): Promise<Browser> {
  const identities = new MemoryIdentities();
  if (isLive) identities.live.set('access-1', makeSignedIn());
  return signedInBrowser(identities, kept);
}

/** The email of the person an answer names. */
function emailIn(answer: unknown): unknown {
  if (typeof answer !== 'object' || answer === null || !('person' in answer)) return null;
  const { person } = answer;
  return typeof person === 'object' && person !== null && 'email' in person ? person.email : null;
}

test('AC2: of two accounts, the request goes through the one that entered the open workspace, whatever its place', async () => {
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn());
  identities.live.set('access-9', makeSignedIn({ id: 'person-9', email: makeEmail('omar'), name: 'Omar' }));
  const omar = makeAccount('a1123456789abcdef0123', 'access-9', [
    makeEntered({ id: 'lumen-1', name: 'Lumen Works' }),
    makeEntered({ id: 'quill-1', name: 'Quillbrook' }),
  ]);
  const decoy = keptCookie(makeAccount('a0023456789abcdef0123', 'access-1', [makeEntered({ id: 'quill-1' })]));
  const browser = await signedInBrowser(identities, {
    [`old_${decoy[0]}`]: decoy[1],
    ...Object.fromEntries([keptCookie(makeAccount(DANA_SLOT, 'access-1')), keptCookie(omar)]),
    vikha_workspace: 'quill-1',
  });
  const [status, answer] = await browser({ path: '/api/session' });
  assert.deepEqual([status, emailIn(answer)], [200, makeEmail('omar')]);
});

/** What a browser holding Dana's account, its session run out, is answered for this, and then for its session. */
async function throughRenewed(sent: Sent): Promise<readonly [Answer, number, unknown]> {
  const [name, value] = keptCookie(makeAccount(DANA_SLOT, 'access-1'));
  const browser = await danaBrowser({ [name]: value }, false);
  const answer = await browser(sent);
  const [status, session] = await browser({ path: '/api/session' });
  return [answer, status, emailIn(session)];
}

test('AC2, AC4: an account whose session ran out is renewed on a switch or «Add», kept once, renewed, the workspace open', async () => {
  const kept = [`vikha_in_${DANA_SLOT}`, 'vikha_workspace'];
  assert.deepEqual(
    [await throughRenewed(TO_QUILLBROOK), await throughRenewed(ADD_STUDIO)],
    [
      [[200, { workspace: { id: 'quill-1', name: 'Quillbrook' } }, kept], 200, makeEmail()],
      [[201, { workspace: { id: 'made-1', name: 'Studio', address: 'made' } }, kept], 200, makeEmail()],
    ],
  );
});

test('AC1: the lone session lists its workspaces under the account, none open', async () => {
  const browser = await danaBrowser({ vikha_access: 'access-1' }, true);
  const under = { email: makeEmail(), person: null, lastIn: null, current: false };
  assert.deepEqual(await listed(browser), {
    workspaces: [
      makeListedRow(under),
      makeListedRow({ ...under, id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' }),
    ],
  });
});

test('#388: a sign-in whose person has yet to choose serves the browser only while no workspace is open', async () => {
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn());
  identities.live.set('access-8', makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar' }));
  const [name, value] = keptCookie(makeAccount(DANA_SLOT, 'access-8', []));
  const named: unknown[] = [];
  for (const open of [{ vikha_workspace: 'quill-1' }, {}]) {
    const browser = await signedInBrowser(identities, { vikha_access: 'access-1', [name]: value, ...open });
    named.push(emailIn((await browser({ path: '/api/session' }))[1]));
  }
  assert.deepEqual(named, ['dana@acme.example', 'omar@acme.example']);
});

test('AC1: beside a kept sign-in that belongs there too, the lone session lists only what is left', async () => {
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn());
  identities.live.set('access-9', makeSignedIn({ id: 'person-9', email: makeEmail('omar'), name: 'Omar' }));
  const way = { kind: 'account', session: makeSession({ access: 'access-9' }), email: makeEmail('omar') } as const;
  const [name, value] = keptCookie(makeKeptSignIn({ slot: DANA_SLOT, way, entered: [] }));
  const { belonging, door } = await openKeptCopy();
  for (const person of ['dana', 'omar']) belonging.theirs.set(makeEmail(person), ['workspace-1']);
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  const others = { ...DANA_IN, [makeEmail('omar')]: [makeMembership({ id: 'workspace-1' })] };
  const browser = await browserOn({ signIn }, { vikha_access: 'access-1', [name]: value }, { others });
  const { workspaces } = z
    .object({ workspaces: z.array(z.object({ email: z.string() })) })
    .parse(await listed(browser));
  assert.deepEqual(
    workspaces.map(({ email }) => email),
    [makeEmail('omar'), makeEmail()],
  );
});

test('AC1: the lone session, carried by its refresh token alone, is renewed where it was kept', async () => {
  const browser = await danaBrowser({ vikha_refresh: 'refresh-1' }, false);
  const [status, , cookies] = await browser({ path: '/api/workspaces' });
  const [again] = await browser({ path: '/api/session' });
  assert.deepEqual([status, cookies, again], [200, ['vikha_access', 'vikha_refresh'], 200]);
});

test('AC2, AC4: a switch or «Add» through the lone session, still live, opens the workspace and keeps nothing else', async () => {
  const browser = await danaBrowser({ vikha_access: 'access-1' }, true);
  assert.deepEqual(
    [await browser(TO_QUILLBROOK), await browser(ADD_STUDIO)],
    [
      [200, { workspace: { id: 'quill-1', name: 'Quillbrook' } }, ['vikha_workspace']],
      [201, { workspace: { id: 'made-1', name: 'Studio', address: 'made' } }, ['vikha_workspace']],
    ],
  );
});

test('a sign-in server that answers «not now» has said nothing: a kept sign-in stays, and is served once it answers', async () => {
  const identities = new MemoryIdentities();
  const ranOut = answer({ code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' }, 403);
  const busy = answer({ code: 409, error_code: 'conflict', msg: 'Too many concurrent token refresh requests' }, 409);
  const renewed = answer({ access_token: 'access-2', refresh_token: 'refresh-2' });
  answeredBy(identities, ranOut, busy, ranOut, renewed, answer(makeAuthUser(makeGoogleAccount())));
  const [name, value] = keptCookie(makeAccount(DANA_SLOT, 'access-1'));
  const browser = await signedInBrowser(identities, { [name]: value });
  const [failed, , set] = await browser({ path: '/api/session' });
  const [served, session] = await browser({ path: '/api/session' });
  assert.deepEqual([failed, set, served, emailIn(session)], [500, [], 200, makeEmail()]);
});

test('a kept sign-in cookie that is not one, unreadable or of another shape, is no sign-in', async () => {
  const shapeless = Buffer.from(JSON.stringify({ way: { kind: 'name' } })).toString('base64url');
  const browser = await danaBrowser(
    { [`vikha_in_${DANA_SLOT}`]: 'not-json', vikha_in_n0123456789abcdef0123: shapeless },
    true,
  );
  const [status] = await browser({ path: '/api/session' });
  assert.deepEqual([status, await listed(browser)], [401, { workspaces: [] }]);
});

test('AC4: «Add» through the lone session, renewed on the way, keeps it renewed and opens the new workspace', async () => {
  const browser = await danaBrowser({ vikha_refresh: 'refresh-1' }, false);
  const added = await browser(ADD_STUDIO);
  const [again] = await browser({ path: '/api/session' });
  assert.deepEqual(
    [added, again],
    [
      [
        201,
        { workspace: { id: 'made-1', name: 'Studio', address: 'made' } },
        ['vikha_workspace', 'vikha_access', 'vikha_refresh'],
      ],
      200,
    ],
  );
});

test('a name entered where no workspace is held keeps the name and opens nothing', () => {
  const signIn = makeKeptSignIn({ entered: [] });
  assert.deepEqual(enteringLines([], signIn, null), [signInLine(signIn)]);
});

test('a person the workspace served cannot tell about is asked to sign in', async () => {
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn());
  const [name, value] = keptCookie(makeAccount(DANA_SLOT, 'access-1'));
  const browser = await signedInBrowser(identities, { [name]: value }, { signIn: null });
  const [status, answer] = await browser({ path: '/api/session' });
  assert.deepEqual([status, emailIn(answer)], [401, null]);
});

test('AC1: the lone session is renewed in the cookies it was kept in, for the whole site, thirty days', () => {
  const kept = 'Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax';
  assert.deepEqual(loneLines(makeSession({ access: 'access-2', refresh: 'refresh-2' })), [
    `vikha_access=access-2; ${kept}`,
    `vikha_refresh=refresh-2; ${kept}`,
  ]);
});
