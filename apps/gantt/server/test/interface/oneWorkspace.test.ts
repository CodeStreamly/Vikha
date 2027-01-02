// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switcher of an app that serves one workspace (#245): it lists that one, opens no other and makes none beside it.
 *
 * @remarks
 * Called without a socket, by a browser that keeps its cookies. The copy runs on its own machine and holds Acme
 * (`workspace-1`) only; whoever enters by name is its owner. With sign-in set up, a live lone session `access-1`
 * (`loneSession.ts`) is let in as belonging to the copy; Acme's team has Dana, not Nadia. So two people are in Acme
 * once Ola entered, Dana alone before; an app of one workspace keeps no day anybody came in.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { makeApp } from '../../src/interface/http.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import { CountingSecrets } from '../access.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import {
  browsing,
  makeAskedWorkspace,
  makeEntered,
  makeHeldSignIn,
  makeMembership,
  type Answer,
  type Browser,
} from '../switching.ts';

/** The switcher's one row: Acme, under Ola's name, hers, open, two people in it and no day kept. */
function makeAcmeRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const said = { email: null, person: 'Ola', members: 2, lastIn: null };
  return { ...makeMembership({ id: 'workspace-1' }), ...said, current: true, expired: false, ...over };
}

/** A browser on the app over Acme alone, whose team keeps these members of its own (none by default), Ola entered by name. */
async function olaOnAcme(members = new MemoryMembers()): Promise<Browser> {
  const root = folder();
  const acme = await services(root, new KeptReports());
  const served = { ...acme, team: new TeamAccess(acme.workspace, members) };
  const browser = browsing(makeApp(served, { static: root, hosts: new Set() }));
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  return browser;
}

test('AC1: the one workspace is listed under the name entered, with the role there, open', async () => {
  const browser = await olaOnAcme();
  const [status, answer] = await browser({ path: '/api/workspaces' });
  assert.deepEqual(
    [status, answer],
    [
      200,
      {
        workspaces: [makeAcmeRow({ last: true })],
      },
    ],
  );
});

test('#388 AC1: who is only invited is not among the people of the one workspace', async () => {
  const members = new MemoryMembers();
  const zora = workspaceMember({ email: makeEmail('zora'), person: null, role: 'member', state: 'invited' });
  await members.keep('workspace-1', { member: zora, by: makeEmail(), note: '' });
  const [, answer] = await (await olaOnAcme(members))({ path: '/api/workspaces' });
  assert.deepEqual(answer, { workspaces: [makeAcmeRow({ last: true })] });
});

test('the one workspace is served by its own id, and nothing by another', async () => {
  const acme = await services(folder(), new KeptReports());
  const served = oneWorkspace(acme);
  assert.deepEqual([(await served.of('workspace-1')) === acme, await served.of('quill-1')], [true, null]);
});

test('#766 AC1: the one workspace is found at its own address alone, and at none while the copy is empty', async () => {
  const acme = await services(folder(), new KeptReports());
  const { copy } = await openCopy();
  const [served, empty] = [oneWorkspace(acme), oneWorkspace({ ...acme, workspace: copy })];
  assert.deepEqual(
    [await served.at('acme'), await served.at('quill'), await empty.at('acme')],
    [{ id: 'workspace-1', name: 'Acme', address: 'acme' }, null, null],
  );
});

test('AC5: a switch to a workspace the app does not serve is 403', async () => {
  const browser = await olaOnAcme();
  const [status] = await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'quill-1' } });
  assert.equal(status, 403);
});

test('AC4: «Add» is refused where the app serves one workspace, no address is free there, and nothing else is listed', async () => {
  const browser = await olaOnAcme();
  const free = await browser({ path: '/api/workspaces/address?address=studio' });
  const added = await browser({ method: 'POST', path: '/api/workspaces', body: { name: 'Studio' } });
  const [, answer] = await browser({ path: '/api/workspaces' });
  assert.deepEqual(
    [free, added, answer],
    [
      [200, { ok: false }, []],
      [422, { error: 'This copy serves one workspace' }, []],
      {
        workspaces: [makeAcmeRow({ last: true })],
      },
    ],
  );
});

/** What the one-workspace app over this copy lists for a browser holding the lone session of this person. */
async function listedFor(over: { readonly empty: boolean; readonly email: string }): Promise<Answer> {
  const root = folder();
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn({ id: 'person-7', email: over.email }));
  const { copy, belonging, door } = over.empty ? await openCopy() : await openKeptCopy();
  belonging.theirs.set(over.email, ['workspace-1']);
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  const acme = await services(root, new KeptReports());
  const served = { ...acme, signIn, ...(over.empty ? { workspace: copy } : {}) };
  const browser = browsing(makeApp(served, { static: root, hosts: new Set() }), { vikha_access: 'access-1' });
  return browser({ path: '/api/workspaces' });
}

test('AC1: the lone session, which entered nothing, is listed the one workspace when its person is in its team', async () => {
  assert.deepEqual(await listedFor({ empty: false, email: makeEmail() }), [
    200,
    { workspaces: [makeAcmeRow({ email: makeEmail(), person: null, role: 'member', members: 1, current: false })] },
    [],
  ]);
});

test('AC1: a person not in the team of the one workspace, or in a copy that holds none, is listed nothing', async () => {
  const nothing = [200, { workspaces: [] }, []];
  assert.deepEqual(
    [
      await listedFor({ empty: false, email: makeEmail('nadia') }),
      await listedFor({ empty: true, email: makeEmail() }),
    ],
    [nothing, nothing],
  );
});

test('AC4: the one workspace is not made by the switcher either, while the copy holds none', async () => {
  const { copy } = await openCopy();
  const { switcher } = oneWorkspace({ ...(await services(folder(), new KeptReports())), workspace: copy });
  await assert.rejects(switcher.addFirst(makeSignedIn(), makeAskedWorkspace()), {
    name: 'RefusedError',
    message: 'This copy serves one workspace',
  });
});

test('the one workspace is listed once, whether a browser entered it, entered it after another, or never did', async () => {
  const { switcher } = oneWorkspace(await services(folder(), new KeptReports()));
  const [quill, acme] = [makeEntered({ id: 'quill-1' }), makeEntered({ id: 'workspace-1' })];
  const listed: string[][] = [];
  for (const entered of [[acme], [quill, acme], [quill]]) {
    const rows = await switcher.rows([makeHeldSignIn({ entered })], null);
    listed.push(rows.map(({ id }) => id));
  }
  assert.deepEqual(listed, [['workspace-1'], ['workspace-1'], ['workspace-1']]);
});

test('the word of the database is waited for by who signed in; where nobody signs in the plan opens without it', async () => {
  const gone = (): Promise<never> => Promise.reject(new Error('The database is gone'));
  const root = folder();
  const open = await services(root, new KeptReports());
  open.workspace.heldAsKept = gone;
  const { app, memory } = await makeSignedInApp(makeEmail('nadia'));
  memory.copy.heldAsKept = gone;
  const anybody = browsing(makeApp(open, { static: root, hosts: new Set() }));
  const dana = browsing(app, { vikha_access: 'access-1' });
  const [[unasked], [asked]] = [await anybody({ path: '/api/plan' }), await dana({ path: '/api/plan' })];
  assert.deepEqual([unasked, asked], [200, 500]);
});
