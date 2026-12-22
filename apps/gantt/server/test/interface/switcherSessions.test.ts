// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switcher over HTTP with accounts signed in (#245): several accounts in one browser, a session renewed on the
 * way, and the session a browser kept before it kept several.
 *
 * @remarks
 * Called without a socket, as `test/interface/switcher.test.ts` is. The sign-in server is in memory: `access-1` is
 * Dana's until it is made to run out, `refresh-1` renews it once to `access-2`, and `access-9` is Omar's. Dana owns Acme
 * (`workspace-1`) and is a member of Quillbrook (`quill-1`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { enteringLines, renewedLines, signInLine } from '../../src/interface/signIns.ts';
import type { Services } from '../../src/interface/services.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { browserOn, listed } from '../switcherApp.ts';
import { makeEntered, makeKeptSignIn, makeMembership, type Answer, type Browser, type Sent } from '../switching.ts';

/** Dana's memberships: owner of Acme, member of Quillbrook. */
const DANA_IN = {
  [makeEmail()]: [
    makeMembership({ id: 'workspace-1' }),
    makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' }),
  ],
};

/** The cookie a browser keeps for this sign-in, as its name and value. */
function keptCookie(signIn: KeptSignIn): [string, string] {
  const [pair = ''] = signInLine(signIn).split(';');
  const at = pair.indexOf('=');
  return [pair.slice(0, at), pair.slice(at + 1)];
}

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

test('AC1: the session a browser kept before it kept several lists its workspaces under the account, none open', async () => {
  const browser = await danaBrowser({ vikha_access: 'access-1' }, true);
  assert.deepEqual(await listed(browser), {
    workspaces: [
      {
        id: 'workspace-1',
        name: 'Acme',
        address: 'acme',
        email: makeEmail(),
        role: 'owner',
        current: false,
        expired: false,
      },
      {
        id: 'quill-1',
        name: 'Quillbrook',
        address: 'quillbrook',
        email: makeEmail(),
        role: 'member',
        current: false,
        expired: false,
      },
    ],
  });
});

test('AC1: the session kept before, carried by its refresh token alone, is renewed where it was kept', async () => {
  const browser = await danaBrowser({ vikha_refresh: 'refresh-1' }, false);
  const [status, , cookies] = await browser({ path: '/api/workspaces' });
  const [again] = await browser({ path: '/api/session' });
  assert.deepEqual([status, cookies, again], [200, ['vikha_access', 'vikha_refresh'], 200]);
});

test('AC2, AC4: a switch or «Add» through the session kept before, still live, opens the workspace and keeps nothing else', async () => {
  const browser = await danaBrowser({ vikha_access: 'access-1' }, true);
  assert.deepEqual(
    [await browser(TO_QUILLBROOK), await browser(ADD_STUDIO)],
    [
      [200, { workspace: { id: 'quill-1', name: 'Quillbrook' } }, ['vikha_workspace']],
      [201, { workspace: { id: 'made-1', name: 'Studio', address: 'made' } }, ['vikha_workspace']],
    ],
  );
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

test('AC4: «Add» through the session kept before, renewed on the way, keeps it renewed and opens the new workspace', async () => {
  const browser = await danaBrowser({ vikha_refresh: 'refresh-1' }, false);
  const added = await browser(ADD_STUDIO);
  const [again] = await browser({ path: '/api/session' });
  assert.deepEqual(
    [added, again],
    [
      [
        201,
        { workspace: { id: 'made-1', name: 'Studio', address: 'made' } },
        ['vikha_access', 'vikha_refresh', 'vikha_workspace'],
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

test('AC1: the session kept before is renewed in the cookies it was kept in, for the whole site, thirty days', () => {
  const kept = 'Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax';
  assert.deepEqual(renewedLines(null, makeSession({ access: 'access-2', refresh: 'refresh-2' })), [
    `vikha_access=access-2; ${kept}`,
    `vikha_refresh=refresh-2; ${kept}`,
  ]);
});
