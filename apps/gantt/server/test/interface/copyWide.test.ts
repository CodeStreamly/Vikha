// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What acts on the whole copy, its updates, is served from the copy's first workspace, whichever workspace the person's
 * request would be served from; the agents' consent window follows the person's workspace.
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
import { makeKeptWorkspace, makeNewcomer, MemoryMembers, openKeptCopy } from '../copying.ts';
import { CALLBACK, makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy } from '../naming.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { makeMembership, MemorySwitcherWorkspaces } from '../switching.ts';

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

/**
 * The app over the copy's first (Nadia's, Dana a manager there) and Dana's own, every request of hers in her own; the
 * switcher finds what it finds there unless a test gives another.
 */
async function twoWorkspacesApp(
  over: Partial<ServedWorkspaces> = {},
): Promise<(request: Request) => Promise<Response>> {
  const identities = new MemoryIdentities();
  identities.live.set('access-1', makeSignedIn());
  const managers = new MemoryMembers();
  const hired = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager' });
  await managers.keep('workspace-1', { member: hired, by: makeEmail('nadia'), note: '' });
  const first = await workspaceOf(makeEmail('nadia'), managers, identities);
  const own = await workspaceOf(makeEmail(), new MemoryMembers(), identities);
  const served = { ...oneWorkspace(first.services), forPerson: () => Promise.resolve(own.services), ...over };
  const app = makeApp(first.services, { static: first.root, hosts: new Set() }, served);
  return async (request) => app.fetch(request);
}

/** The request with Dana's session on it. */
function asDana(request: Request): Request {
  for (const [name, value] of Object.entries(DANA)) request.headers.set(name, value);
  return request;
}

test('updating the copy takes the right in its first workspace: a manager there who owns another gets 403', async () => {
  const fetch = await twoWorkspacesApp();
  const answers = [
    await fetch(asDana(posted('/api/updates/check', {}))),
    await fetch(asDana(posted('/api/updates', { version: '1.5.0' }))),
  ];
  assert.deepEqual(await Promise.all(answers.map(async (answer) => [answer.status, await answer.json()])), [
    [403, { error: 'You may not edit the settings of this workspace' }],
    [403, { error: 'You may not edit the settings of this workspace' }],
  ]);
});

test('once the first is deleted and the copy opened again, the owner of a demo beside it gets 403 for the updates', async () => {
  const { settings } = makeKeptWorkspace();
  const nadias = makeKeptWorkspace({ settings: { ...settings, team: {}, owner: makeEmail('nadia') } });
  const { workspaces, first } = await openNamedCopy(new MemoryWorkspaces(nadias));
  await workspaces.welcome(makeNewcomer({ id: 'dev-1', email: makeEmail() }));
  await workspaces.first().remove({ by: 'copy key', name: 'Acme' });
  const copy = (await openNamedCopy(first.store)).workspaces.first();
  const base = await services(folder(), new KeptReports());
  const none: Services = { ...base, workspace: copy, team: new TeamAccess(copy, first.members) };
  const fetch = await twoWorkspacesApp({ first: () => none });
  const answers = [
    await fetch(asDana(toCopy('/api/updates'))),
    await fetch(asDana(posted('/api/updates/check', {}))),
    await fetch(asDana(posted('/api/updates', { version: '1.5.0' }))),
  ];
  assert.deepEqual(
    first.store.beside.map((one) => [one.name, one.settings.owner]),
    [['Demo', 'dana@acme.example']],
  );
  assert.deepEqual(await Promise.all(answers.map(async (answer) => [answer.status, await answer.json()])), [
    [403, { error: 'You are not in this workspace' }],
    [403, { error: 'You are not in this workspace' }],
    [403, { error: 'You are not in this workspace' }],
  ]);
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
