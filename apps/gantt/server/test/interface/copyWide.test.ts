// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What acts on the whole copy, its updates: on a server it is served from the copy's first workspace, whichever
 * workspace the person's request would be served from, on its own machine from the person's; the agents' consent window
 * follows the person's workspace on both.
 *
 * @remarks
 * Called without a socket. The copy holds two workspaces: its first, owned by Nadia, where Dana is a manager, and
 * Dana's own, where she is the owner and where every other request of hers is served from (her own first).
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { makeApp } from '../../src/interface/http.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import type { ServedWorkspaces, Services } from '../../src/interface/services.ts';
import { CountingSecrets, makeAccess } from '../access.ts';
import { authorizeQuery, CONSENT_HTML, posted, toCopy } from '../authorizing.ts';
import { makeKeptWorkspace, makeNewcomer, openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { CALLBACK, makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { demoMadeFor, openNamedCopy } from '../naming.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { SERVER } from '../sharedCopy.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { makeMembership, MemorySwitcherWorkspaces } from '../switching.ts';
import { heldAs, holding, madeMember, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** Dana's session, as her browser sends it with the cookie naming her own workspace. */
const DANA = { Cookie: 'vikha_access=access-1; vikha_workspace=dana-own' };

/** The services of a workspace owned by this email, its members as kept, over this sign-in. */
async function workspaceOf(owner: string, members: MemoryMembers, identities: MemoryIdentities) {
  const root = folder();
  writeFileSync(join(root, 'consent.html'), CONSENT_HTML);
  const { copy, door } = await openKeptCopy();
  await copy.enter(owner);
  const made = makeAccess();
  const parts = { access: made.access, tokens: made.tokens, connections: made.connections };
  const base = await services(root, new KeptReports());
  const own: Services = {
    ...base,
    ...parts,
    workspace: copy,
    signIn: new SignInService(identities, new CountingSecrets(), door),
    team: new TeamAccess(copy, members),
  };
  return { services: own, root };
}

/** Nadia's workspace, Dana a manager there, and Dana's own, Dana signed in to both. */
async function nadiasAndDanas() {
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn());
  const managers = new MemoryMembers();
  const hired = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager' });
  await managers.keep('workspace-1', { member: hired, by: makeEmail('nadia'), note: '' });
  const nadias = await workspaceOf(makeEmail('nadia'), managers, identities);
  return { nadias, danas: await workspaceOf(makeEmail(), new MemoryMembers(), identities) };
}

/**
 * The app over the copy's first (Nadia's, Dana a manager there) and Dana's own, every request of hers in her own; the
 * switcher finds what it finds there unless a test gives another.
 *
 * @remarks
 * The copy is on its own machine unless it answers public `hosts`.
 */
async function twoWorkspacesApp(
  over: Partial<ServedWorkspaces> = {},
  hosts: readonly string[] = [],
): Promise<(request: Request) => Promise<Response>> {
  const { nadias: first, danas: own } = await nadiasAndDanas();
  const served = { ...oneWorkspace(first.services), forPerson: () => Promise.resolve(own.services), ...over };
  const shared = { ...served.first(), signIn: first.services.signIn };
  const app = makeApp(shared, { static: first.root, hosts: new Set(hosts) }, served);
  return async (request) => app.fetch(request);
}

/** The request with Dana's session on it. */
function asDana(request: Request): Request {
  for (const [name, value] of Object.entries(DANA)) request.headers.set(name, value);
  return request;
}

/** The answers to Dana reading the updates, asking for new releases and starting an update. */
async function danasUpdates(fetch: (request: Request) => Promise<Response>): Promise<[number, unknown][]> {
  const asked = [
    toCopy('/api/updates'),
    posted('/api/updates/check', {}),
    posted('/api/updates', { version: '1.5.0' }),
  ];
  const answers: [number, unknown][] = [];
  for (const request of asked) {
    const answer = await fetch(asDana(request));
    answers.push([answer.status, await answer.json()]);
  }
  return answers;
}

test('on a server a manager of the first workspace who owns another only reads the updates', async () => {
  const [read, ...changes] = await danasUpdates(await twoWorkspacesApp({}, [SERVER]));
  assert.equal(read?.[0], 200);
  assert.deepEqual(changes, [
    [403, { error: 'Only the owner of this copy asks for new releases' }],
    [403, { error: 'Only the owner of this copy starts an update' }],
  ]);
});

test('on a server the owner of the first workspace updates the copy from another they have open, a manager there', async () => {
  const { nadias, danas } = await nadiasAndDanas();
  const turned = { first: () => danas.services, forPerson: () => Promise.resolve(nadias.services) };
  const answers = await danasUpdates(await twoWorkspacesApp(turned, [SERVER]));
  assert.deepEqual(
    answers.map(([status]) => status),
    [200, 200, 422],
  );
});

/** The services of the copy's first workspace, deleted and the copy opened again, Dana owning a demo beside it. */
async function firstDeleted(): Promise<Services> {
  const { settings } = makeKeptWorkspace();
  const nadias = makeKeptWorkspace({ settings: { ...settings, team: {}, owner: makeEmail('nadia') } });
  const { workspaces, first } = await openNamedCopy(new MemoryWorkspaces(nadias));
  await demoMadeFor({ workspaces }, makeNewcomer({ id: 'dev-1', email: makeEmail() }));
  await workspaces.first().remove({ by: 'copy key', name: 'Acme' });
  assert.deepEqual(
    first.store.beside.map((one) => [one.name, one.settings.owner]),
    [['Demo', 'dana@acme.example']],
  );
  const copy = (await openNamedCopy(first.store)).workspaces.first();
  const base = await services(folder(), new KeptReports());
  return { ...base, workspace: copy, team: new TeamAccess(copy, first.members) };
}

test('on a server whose first workspace was deleted the owner of a demo beside it reaches no updates', async () => {
  const none = await firstDeleted();
  assert.deepEqual(await danasUpdates(await twoWorkspacesApp({ first: () => none }, [SERVER])), [
    [403, { error: 'You are not in this workspace' }],
    [403, { error: 'Only the owner of this copy asks for new releases' }],
    [403, { error: 'Only the owner of this copy starts an update' }],
  ]);
});

test.each([
  ['the account the environment names as the copy’s owner reaches the updates', makeEmail(), [200, 200, 422]],
  ['whoever else owns a workspace only reads the updates', makeEmail('nadia'), [200, 403, 403]],
])('on a server whose first workspace was deleted %s', async (_whose, namedOwner, expected) => {
  const none = { ...(await firstDeleted()), namedOwner };
  const answers = await danasUpdates(await twoWorkspacesApp({ first: () => none }, [SERVER]));
  assert.deepEqual(
    answers.map(([status]) => status),
    expected,
  );
});

test('on a server nobody reaches the updates at the address of a workspace they are not in', async () => {
  const copy = await waitingCopy();
  await madeMember(copy);
  holding(copy, NET, [heldAs(copy, makeOmar())]);
  await copy.browser.ask(`${NET}/api/workspaces`);
  const { status, body } = await copy.browser.ask('https://quillbrook.vikha.acme.example/api/updates');
  const error = 'You are not in the workspace at this address';
  assert.deepEqual([status, body], [403, { error, reason: 'not-a-member' }]);
});

test('on its own machine the owner of a demo reaches the updates once the first workspace was deleted', async () => {
  const none = await firstDeleted();
  const [read, checked, started] = await danasUpdates(await twoWorkspacesApp({ first: () => none }));
  assert.deepEqual([read?.[0], checked?.[0]], [200, 200]);
  assert.deepEqual(started, [422, { error: 'this copy is updated by command, in its folder: bash upgrade.sh 1.5.0' }]);
});

test('AC6: a client registered with the copy is allowed in the workspace a person of another one is served from', async () => {
  const fetch = await twoWorkspacesApp();
  await fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  const shown = await fetch(asDana(toCopy(`/mcp/consent?${authorizeQuery()}`)));
  const allowed = await fetch(
    asDana(posted('/mcp/consent', { request: authorizeQuery(), answer: 'allow', rights: 'read' })),
  );
  assert.deepEqual(
    [shown.status, allowed.status, await allowed.json()],
    [200, 200, { redirect: `${CALLBACK}?code=secret-1&state=state-1` }],
  );
});

test.each([
  ['she is not in, though her request would be served from it', 'workspace-1'],
  ['she is in, once her request is served from another', 'acme-1'],
])('a client is never allowed in a workspace %s', async (_which, workspace) => {
  const hers = new MemorySwitcherWorkspaces({ [makeEmail()]: [makeMembership()] });
  const fetch = await twoWorkspacesApp({ switcher: new WorkspaceSwitcher(hers) });
  await fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  const answer = { request: authorizeQuery(), answer: 'allow', rights: 'read', workspace };
  const allowed = await fetch(asDana(posted('/mcp/consent', answer)));
  assert.deepEqual(
    [allowed.status, await allowed.json()],
    [403, { error: 'You are not in this workspace', redirect: null }],
  );
});
