// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher over HTTP (#245): the browser's sign-ins listed with their workspaces, a switch, a new
 * workspace, the refusals, and a sign-in that ran out.
 *
 * @remarks
 * Called without a socket, as the router answers, by a browser that keeps its cookies between requests. The copy runs
 * on its own machine without sign-in: Ola and Omar enter by name, each a person of their own (#379) who opens their own
 * first workspace on entering, each the owner of Acme (`workspace-1`) and a member of Quillbrook (`quill-1`); Lumen
 * Works is Omar's. The workspaces the switcher meets are in memory (`test/switching.ts`); a request is served
 * Quillbrook when it asks for it, else Acme. The rows go by the browser's sign-ins in the order of their cookies'
 * slots, Omar's (`n5420...`) before Ola's (`n9140...`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { SignInService } from '../../src/application/signIn.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { dataAddress, makePicture, makeProfile, MemoryProfiles, profilesOver } from '../profiles.ts';
import { KeptReports } from '../serving.ts';
import { MemoryIdentities } from '../signingIn.ts';
import { browserOn, listed } from '../switcherApp.ts';
import { makeEntered, makeKeptSignIn, type Browser } from '../switching.ts';

/** The cookie Ola's name is kept in. */
const OLA = 'vikha_in_n914029106ccb977bde0e_1800000000';

/** The name a workspace's settings carry, as the page reads them. */
function nameIn(answer: unknown): unknown {
  if (typeof answer !== 'object' || answer === null || !('workspace' in answer)) return null;
  const { workspace } = answer;
  return typeof workspace === 'object' && workspace !== null && 'name' in workspace ? workspace.name : null;
}

/** The status and the name of the workspace the browser's next request is served from. */
async function servedName(browser: Browser): Promise<readonly [number, unknown]> {
  const [status, answer] = await browser({ path: '/api/workspace' });
  return [status, nameIn(answer)];
}

/** A row as the browser is answered it: Acme, under the name entered, its owner's, not open. */
function makeRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const row = { id: 'workspace-1', name: 'Acme', address: 'acme', logo: null, email: null, role: 'owner' };
  return { ...row, current: false, expired: false, ...over };
}

test('AC1: two names entered list both workspaces, each under its name, with the role there, the open one marked', async () => {
  const browser = await browserOn();
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'quill-1' } });
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Omar' } });
  assert.deepEqual(await listed(browser), {
    workspaces: [
      {
        id: 'workspace-1',
        name: 'Acme',
        address: 'acme',
        logo: null,
        email: null,
        role: 'owner',
        current: true,
        expired: false,
      },
      {
        id: 'quill-1',
        name: 'Quillbrook',
        address: 'quillbrook',
        logo: null,
        email: null,
        role: 'member',
        current: false,
        expired: false,
      },
    ],
  });
});

test("AC2: the workspace switched to serves every next request, and switching back serves the first's again", async () => {
  const browser = await browserOn();
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const switched = await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'quill-1' } });
  const there = await servedName(browser);
  await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'workspace-1' } });
  assert.deepEqual(
    [switched, there, await servedName(browser)],
    [
      [200, { workspace: { id: 'quill-1', name: 'Quillbrook' } }, [OLA, 'vikha_workspace']],
      [200, 'Quillbrook'],
      [200, 'Acme'],
    ],
  );
});

test('AC3: a browser coming back is served the workspace it last switched to', async () => {
  const browser = await browserOn();
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'quill-1' } });
  const [, , again] = await browser({ path: '/api/session' });
  assert.deepEqual([await servedName(browser), again], [[200, 'Quillbrook'], []]);
});

test('AC3: a Google sign-in that ran out keeps its workspace listed by its name, with no role, and opens nothing', async () => {
  const signIn = new SignInService(new MemoryIdentities(), new CountingSecrets(), (await openKeptCopy()).door);
  const lumen = makeEntered({ id: 'lumen-1', name: 'Lumen Works' });
  const way = { kind: 'account', session: { access: 'gone-1', refresh: 'gone-2' }, email: makeEmail('omar') } as const;
  const [cookie = ''] = signInLine(makeKeptSignIn({ slot: 'a0123456789abcdef0123', way, entered: [lumen] })).split(';');
  const [name = '', value = ''] = cookie.split('=');
  const browser = await browserOn({ signIn }, { [name]: value });
  const listing = await listed(browser);
  const opened = await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'lumen-1' } });
  assert.deepEqual(
    [listing, opened[0]],
    [
      {
        workspaces: [
          {
            id: 'lumen-1',
            name: 'Lumen Works',
            address: null,
            logo: null,
            email: makeEmail('omar'),
            role: null,
            current: true,
            expired: true,
          },
        ],
      },
      403,
    ],
  );
});

test('AC5: a switch to a workspace no sign-in of the browser belongs to is 403 and sets nothing', async () => {
  const browser = await browserOn();
  const stranger = await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'quill-1' } });
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const other = await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'lumen-1' } });
  const refusal = { error: 'No sign-in of this browser belongs to that workspace' };
  assert.deepEqual(
    [stranger, other],
    [
      [403, refusal, []],
      [403, refusal, []],
    ],
  );
});

test('AC4: «Add» makes an empty workspace owned by the person and opens it, still signed in', async () => {
  const browser = await browserOn();
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const added = await browser({ method: 'POST', path: '/api/workspaces', body: { name: 'Studio' } });
  const [session] = await browser({ path: '/api/session' });
  assert.deepEqual(
    [added, session, await listed(browser)],
    [
      [201, { workspace: { id: 'made-1', name: 'Studio', address: 'made' } }, [OLA, 'vikha_workspace']],
      200,
      {
        workspaces: [
          makeRow(),
          makeRow({ id: 'made-1', name: 'Studio', address: 'made', current: true }),
          makeRow({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' }),
        ],
      },
    ],
  );
});

/** A workspace asked for by Ola, seen in it as this name with this photo. */
function makeAsked(name: string, picture: string | null): { path: string; method: string; body: object } {
  return { method: 'POST', path: '/api/workspaces', body: { name: 'Studio', person: { name, picture } } };
}

test('#393 AC1: who makes a workspace is seen in it by the name and photo they gave, and nowhere else', async () => {
  const [open, made] = [new MemoryProfiles(), new MemoryProfiles()];
  const around = { made: { profiles: profilesOver(made) } };
  const browser = await browserOn({ profiles: profilesOver(open) }, {}, around);
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const [added] = await browser(makeAsked(' Ola Berg ', dataAddress(makePicture('a'))));
  const seen = makeProfile({ email: nameEmail('Ola'), name: 'Ola Berg', picture: { version: 'a' } });
  assert.deepEqual([added, await made.all(), await open.all()], [201, [seen], []]);
});

test('#393 AC1: a workspace whose maker’s name was not kept is theirs all the same, and the failure is reported', async () => {
  const reporter = new KeptReports();
  const keep = () => Promise.reject(new Error('down'));
  const made = { reporter, profiles: Object.assign(profilesOver(new MemoryProfiles()), { keep }) };
  const browser = await browserOn({}, {}, { made });
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const [added] = await browser(makeAsked('Ola Berg', null));
  assert.deepEqual([added, reporter.reports.length], [201, 1]);
});

test('#393 AC3: a maker’s photo that is no picture is refused before anything is made', async () => {
  const browser = await browserOn();
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const [refused] = await browser(makeAsked('Ola Berg', 'data:image/gif;base64,R0lGODlh'));
  const { workspaces } = z.object({ workspaces: z.array(z.unknown()) }).parse(await listed(browser));
  assert.deepEqual([refused, workspaces.length], [400, 2]);
});

test('AC4: «Add» from nobody entered is 401 and makes nothing', async () => {
  const browser = await browserOn();
  assert.deepEqual(await browser({ method: 'POST', path: '/api/workspaces', body: { name: 'Studio' } }), [
    401,
    { error: 'Enter first' },
    [],
  ]);
});
