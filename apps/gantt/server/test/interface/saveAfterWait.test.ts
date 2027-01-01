// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save goes by the rights its sender has once its whole body has come: one who left meanwhile, or whose role was cut,
 * is refused and nothing is kept, and what is kept is narrowed to the rights they have then.
 *
 * @remarks
 * Dana, a manager of Nadia's workspace who edits its settings, sends each body slowly (`test/heldBody.ts`), and what is kept of her place
 * changes before the body ends.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { MemoryNotes } from '../cards.ts';
import { SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets } from '../access.ts';
import { posted, read } from '../authorizing.ts';
import { makeNewcomer, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, danasPeopleClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { put, readAfter } from '../heldBody.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeAcme, SERVER, sharedCopy } from '../sharedCopy.ts';
import { makeCopyClient } from '../ownSignIn.ts';
import { openSettingUp } from '../signInClients.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { MemoryIdentities } from '../signingIn.ts';
import { makeStatusAdded } from '../work.ts';
import { makeTeamToml, makeWorkspaceChanging } from '../workspaces.ts';

/** The answer to one who is not in the workspace. */
const NOT_IN = [403, { error: 'You are not in this workspace' }];

/** Dana's place at first: a manager who edits the settings too. */
const ADMINISTRATOR = { role: 'manager', access: { areas: { settings: 'edit' } } } as const;

/** Dana's client with that place, over settings that nobody kept yet, and the version of what is kept of them. */
async function managing(): Promise<[DanasClient, () => Promise<unknown>]> {
  const { settings } = await services(folder(), new KeptReports());
  const client = await danasClient('read', { dana: ADMINISTRATOR, swapped: { settings } });
  return [client, async () => (await settings.read())?.version ?? null];
}

/** A first save of the shared settings: the limit of blocked days. */
function settingsSave(): Request {
  return put('/api/settings', { settings: { blockedLimit: 5 }, version: null });
}

test('a save whose body ends after its sender left is refused, and nothing is kept', async () => {
  const [client, version] = await managing();
  const answer = await readAfter(client.fetch, fromDana(settingsSave()), () => client.setDana({ state: 'left' }));
  assert.deepEqual([answer, await version()], [NOT_IN, null]);
});

test('a save whose body ends after its sender’s role was cut is refused, and nothing is kept', async () => {
  const [client, version] = await managing();
  const answer = await readAfter(client.fetch, fromDana(settingsSave()), () => client.setDana({ role: 'member' }));
  assert.deepEqual(
    [answer, await version()],
    [[403, { error: 'You may not edit the settings of this workspace' }], null],
  );
});

test('a change of the lists refused once its body has come says the kind it is refused by before', async () => {
  const [client] = await managing();
  const sent = (): Request => fromDana(posted('/api/workspace/work', { change: makeStatusAdded(), comment: '' }));
  const answer = await readAfter(client.fetch, sent(), () => client.setDana({ role: 'member' }));
  const why = { error: 'You may not edit the settings of this workspace', kind: 'elsewhere' };
  assert.deepEqual(
    [answer, await read(await client.fetch(sent()))],
    [
      [403, why],
      [403, why],
    ],
  );
});

test('a save whose body ends after its sender was limited to a project changes nothing that is everyone’s', async () => {
  const [client] = await managing();
  const limited = { role: 'manager', access: { projects: ['acmewebsite'], areas: { settings: 'edit' } } } as const;
  const answer = await readAfter(client.fetch, fromDana(settingsSave()), () => client.setDana(limited));
  assert.deepEqual(answer, [200, { settings: {}, version: 1 }]);
});

test('a save whose sender’s place stays as it was is kept, however long its body takes', async () => {
  const [client, version] = await managing();
  const [status] = await readAfter(client.fetch, fromDana(settingsSave()), () => Promise.resolve());
  assert.deepEqual([status, await version()], [200, 1]);
});

test('on a copy without sign-in a save is kept once its body has come', async () => {
  const [root, reports] = [folder(), new KeptReports()];
  const served = await services(root, reports);
  const app = makeApp(served, { static: root, hosts: new Set() });
  const [status] = await readAfter(
    async (request) => app.fetch(request),
    settingsSave(),
    () => Promise.resolve(),
  );
  assert.deepEqual([status, (await served.settings.read())?.version ?? null], [200, 1]);
});

test('a save that names nobody is refused when sign-in was set up while its body came', async () => {
  const [root, served] = [folder(), await services(folder(), new KeptReports())];
  const copy = { ...served };
  const app = makeApp(copy, { static: root, hosts: new Set() });
  const { door } = await openKeptCopy();
  const answer = await readAfter(
    async (request) => app.fetch(request),
    settingsSave(),
    () => {
      Object.assign(copy, { signIn: new SignInService(new MemoryIdentities(), new CountingSecrets(), door) });
      return Promise.resolve();
    },
  );
  assert.deepEqual([answer, await served.settings.read()], [NOT_IN, null]);
});

test('a save whose sender was taken off the team on another server while its body came is refused', async () => {
  const { app, store, moment } = await sharedCopy();
  store.isTelling = false;
  const sent = put('/api/profile', {});
  sent.headers.set('Cookie', 'vikha_access=dana-1');
  const answer = await readAfter(
    async (request) => app.fetch(request),
    sent,
    async () => {
      const settings = { ...makeAcme('nadia').settings, team: makeTeamToml({ person: [] }) };
      await store.change('workspace-1', makeWorkspaceChanging({ settings }));
      moment.at += 5;
    },
  );
  assert.deepEqual(answer, NOT_IN);
});

test('a save whose body ends after its workspace gave way to another is refused, and the other keeps nothing', async () => {
  const { settings } = await services(folder(), new KeptReports());
  const { app, memory } = await makeSignedInApp(makeEmail(), undefined, { swapped: { settings } });
  const answer = await readAfter(
    async (request) => app.fetch(request),
    fromDana(settingsSave()),
    async () => {
      await memory.copy.remove({ by: 'copy key', name: 'Acme' });
      await memory.copy.welcome(makeNewcomer({ email: makeEmail() }));
    },
  );
  assert.deepEqual([answer, memory.copy.held()?.name, await settings.read()], [NOT_IN, 'Demo', null]);
});

test('a note whose body ends after its author sees nobody else is on nobody they do not see', async () => {
  const notes = new MemoryNotes();
  const dana = await danasPeopleClient({ notes }, { role: 'manager', access: { projects: 'all' } });
  const limited = { role: 'manager', access: { projects: ['elsewhere'] } } as const;
  const [status] = await readAfter(
    dana.fetch,
    fromDana(put('/api/notes', { person: 'pm-1', text: 'Ask about May' })),
    () => dana.setDana(limited),
  );
  assert.deepEqual([status, await notes.of(makeEmail())], [404, {}]);
});

test('on a server the sign-in is set up only by one who still owns the copy once the body has come', async () => {
  const { setup, clients } = await openSettingUp(makeCopyClient());
  const { app, store, moment } = await sharedCopy(SERVER, { signInSetup: setup });
  const sent = put('/api/copy/sign-in', { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' });
  const byNadia = new Request(`https://${SERVER}/api/copy/sign-in`, sent);
  byNadia.headers.set('Host', SERVER);
  byNadia.headers.set('Cookie', 'vikha_access=nadia-1');
  const answer = await readAfter(
    async (request) => app.fetch(request),
    byNadia,
    () => {
      store.kept = makeAcme('omar');
      moment.at += 5;
      return Promise.resolve();
    },
  );
  assert.deepEqual(
    [answer, clients.trials.trial],
    [[403, { error: 'Only the owner of this copy sets up its Google sign-in' }], null],
  );
});
