// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in with Google at a workspace's address (#385): the provider answers at the copy's one address, the answer
 * goes on to the workspace's, and the person ends on the page they asked for, in that workspace or refused there.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { SignInService } from '../../src/application/signIn.ts';
import type { Membership } from '../../src/application/workspacePorts.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { ACME, enterAt, HOME, hostBrowser, openAt, QUILLBROOK, said, type HostBrowser } from '../hostBrowser.ts';
import { makeGoogle, stopTheClock } from '../ownSignIn.ts';
import { makeMembership } from '../switching.ts';
import { refusedStart } from '../visiting.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

stopTheClock();

/** The delete page as a link to it opens. */
const PAGE = '/workspace/delete?workspace=quill-1';

/** Dana's place in Acme, and in Quillbrook. */
const [IN_ACME, IN_QUILLBROOK] = [
  makeMembership({ id: 'workspace-1' }),
  makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' }),
];

/** Settings → Connections with the mark of a sign-in started there. */
const SETTINGS = '/#/settings?tab=connections&came=1';

/** A browser on a copy with its own Google client, Dana in these workspaces, and others by name in theirs. */
async function googleBrowser(
  theirs: readonly Membership[],
  others: Readonly<Record<string, readonly Membership[]>> = {},
): Promise<HostBrowser> {
  const { belonging, door } = await openKeptCopy(theirs.length > 0 ? {} : { settings: makeWorkspaceSettings() });
  if (theirs.length > 0) belonging.theirs.set(makeEmail(), ['workspace-1']);
  const signIn = new SignInService(makeGoogle().google, new CountingSecrets(), door);
  return hostBrowser({ signIn }, { others: { [makeEmail()]: theirs, ...others } });
}

/** Where each step of a sign-in started at this origin sends the browser: to the provider's way back, on, and to its end. */
async function signedInAt(browser: HostBrowser, origin: string, page = PAGE): Promise<(string | null)[]> {
  const started = await browser.ask(`${origin}/auth/start/google?page=${encodeURIComponent(page)}`);
  const to = new URL(started.to ?? '').searchParams;
  const query = new URLSearchParams({ code: 'code-1', state: to.get('state') ?? '' }).toString();
  const on = await browser.ask(`${to.get('redirect_uri') ?? ''}?${query}`);
  const back = await browser.ask(on.to ?? '');
  return [to.get('redirect_uri'), on.to?.split('?')[0] ?? null, back.to];
}

test('AC3: a sign-in started at a workspace’s address ends on the page asked for there, in that workspace', async () => {
  const browser = await googleBrowser([IN_ACME, IN_QUILLBROOK]);
  const steps = await signedInAt(browser, QUILLBROOK);
  assert.deepEqual(
    [steps, await openAt(browser, QUILLBROOK), await openAt(browser, ACME)],
    [['http://127.0.0.1:63300/auth/back', `${QUILLBROOK}/auth/back`, PAGE], 'Quillbrook', 'Acme'],
  );
});

test('AC3, AC6: a sign-in started at the copy’s own address ends there, as before addresses', async () => {
  const browser = await googleBrowser([IN_ACME, IN_QUILLBROOK]);
  const steps = await signedInAt(browser, HOME);
  assert.deepEqual([steps.slice(1), await openAt(browser, HOME)], [[`${HOME}/auth/back`, PAGE], 'Acme']);
});

test('AC4: a person of the copy who signs in at the address of a workspace they are not in is refused there only', async () => {
  const browser = await googleBrowser([IN_ACME]);
  await signedInAt(browser, QUILLBROOK);
  const { status, body } = await browser.ask(`${QUILLBROOK}/api/session`);
  const [line = ''] = browser.set.filter((one) => one.startsWith('vikha_on_'));
  const kept = Buffer.from(line.slice(line.indexOf('=') + 1, line.indexOf(';')), 'base64url').toString();
  const { entered } = z.object({ entered: z.unknown() }).parse(JSON.parse(kept));
  const home = await browser.ask(`${HOME}/api/session`);
  const { reason, email } = z.object({ reason: z.unknown(), email: z.unknown() }).parse(body);
  assert.deepEqual([status, reason, email, entered, home.status], [403, 'not-a-member', makeEmail(), [], 200]);
});

test('AC4: a person of the copy refused at a workspace’s address is told so on the page they asked for there', async () => {
  const steps = await signedInAt(await googleBrowser([IN_ACME]), QUILLBROOK);
  assert.deepEqual(steps.slice(1), [`${QUILLBROOK}/auth/back`, PAGE]);
});

test('an answer that belongs to no sign-in of the copy says it expired, whatever reason it brings', async () => {
  const browser = await googleBrowser([IN_ACME]);
  const { status, to } = await browser.ask(`${HOME}/auth/back?error=access_denied&state=made-up`);
  assert.deepEqual([status, to], [302, '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again&signInWhy=expired']);
});

/** The rows of a browser's workspaces at Acme's address: each one's name, whose it is and whether it ran out. */
const ROWS = z.object({
  workspaces: z.array(
    z
      .object({ name: z.string(), person: z.string().nullable(), email: z.string().nullable(), expired: z.boolean() })
      .transform(({ name, person, email, expired }) => [name, person ?? email, expired]),
  ),
});

test('#770 AC5: an account of another workspace signed in from Settings at Acme’s address is kept beside Acme’s person, whose page it stays', async () => {
  const browser = await googleBrowser([IN_QUILLBROOK], { [nameEmail('Ola')]: [IN_ACME] });
  await enterAt(browser, ACME);
  const [, , end] = await signedInAt(browser, ACME, SETTINGS);
  const { body } = await browser.ask(`${ACME}/api/workspaces`);
  const session = await browser.ask(`${ACME}/api/session`);
  assert.deepEqual(
    [end, said(session).person?.name, ROWS.parse(body).workspaces],
    [
      SETTINGS,
      'Ola',
      [
        ['Acme', 'Ola', false],
        ['Quillbrook', makeEmail(), false],
      ],
    ],
  );
});

test('#770 AC5: an account in no team signed in from Settings at Acme’s address is refused there, told which one it was', async () => {
  const browser = await googleBrowser([], { [nameEmail('Ola')]: [IN_ACME] });
  await enterAt(browser, ACME);
  const [, , end] = await signedInAt(browser, ACME, SETTINGS);
  const { body } = await browser.ask(`${ACME}/api/workspaces`);
  const view = SETTINGS.slice(1);
  assert.deepEqual(
    [end, ROWS.parse(body).workspaces],
    [`${refusedStart(makeEmail())}${view}`, [['Acme', 'Ola', false]]],
  );
});
