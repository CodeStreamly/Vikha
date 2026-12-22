// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each name entered on a copy on its own machine is a person of its own, over HTTP (#379): a new name gets a
 * workspace of its own that starts from the demo and opens; a name never reaches another name's workspace, even when
 * its browser asks for it; the session lists the copy's names to a browser not signed in, on a local copy only; a name
 * leaves that list with its workspace, and with nothing less.
 *
 * @remarks
 * Called without a socket, as the router answers. The copy is empty, its workspaces in memory as the server holds them
 * (`test/naming.ts`), each served with its own plan, money, team and entry; the rest is the fixtures' (`serving.ts`).
 * Ola enters first and gets the demo as the copy's first (`workspace-2`), Dana the next one beside it (`made-1`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import type { CopyWorkspace } from '../../src/application/workspace.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeApp } from '../../src/interface/http.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import type { Services, ServedWorkspaces } from '../../src/interface/services.ts';
import { openNamedCopy, type NamedMemoryCopy } from '../naming.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makePersonNamed } from '../signingIn.ts';
import { browsing, makeNameCookie, type Browser } from '../switching.ts';

/** The fixtures' services with this workspace's own: its plan, money, team and entering by name. */
function makeServicesOf(base: Services, named: NamedMemoryCopy, held: CopyWorkspace): Services {
  const { plans, money, costs } = held.parts();
  const team = new TeamAccess(held, named.first.members);
  return { ...base, workspace: held, team, entry: named.entryIn(held), plan: plans, money, costs };
}

/**
 * The app over an empty copy on its own machine, each workspace served with its own parts, a delete failing with
 * `wipeFailure` when given; a browser that makes one.
 */
async function copyOnHosts(wipeFailure: Error | null = null): Promise<(kept?: Record<string, string>) => Browser> {
  const root = folder();
  const base = await services(root, new KeptReports());
  const named = await openNamedCopy();
  named.first.store.wipeFailure = wipeFailure;
  const make = (held: CopyWorkspace): Services => makeServicesOf(base, named, held);
  const served: ServedWorkspaces = {
    ...oneWorkspace(base),
    first: () => make(named.workspaces.first()),
    forPerson: async (email, asked) => make(await named.workspaces.forPerson(email, asked)),
    switcher: new WorkspaceSwitcher(named.workspaces),
  };
  const app = makeApp(served.first(), { static: root, hosts: new Set() }, served);
  return (kept = {}) => browsing(app, kept);
}

/** The Cookie of a browser that entered by this name, with this workspace asked for. */
function cookiesOf(name: string, open: string): Record<string, string> {
  const [cookie = '', value = ''] = makeNameCookie(name).split('=');
  return { [cookie]: value, vikha_workspace: open };
}

/** The value at this path in an answer's JSON; undefined where it has none. */
function at(body: unknown, ...path: readonly string[]): unknown {
  return path.reduce<unknown>(
    (value, key) => (typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined),
    body,
  );
}

/** Enter by this name in a browser of its own: the browser, and the answer. */
async function entering(browser: () => Browser, name: string): Promise<readonly [Browser, number, unknown]> {
  const own = browser();
  const [status, body] = await own({ method: 'POST', path: '/api/who', body: { name } });
  return [own, status, body];
}

test('AC2: a name the copy does not have gets a workspace of its own from the demo, that name its owner, and it opens', async () => {
  const browser = await copyOnHosts();
  await entering(browser, 'Ola');
  const [dana, status, body] = await entering(browser, 'Dana');
  const [, workspace] = await dana({ path: '/api/workspace' });
  const danaAsOwner = makePersonNamed({ name: 'Dana', email: nameEmail('Dana'), member: 'pm-1' });
  assert.deepEqual(
    [
      status,
      body,
      (await dana({ path: '/api/session' }))[1],
      at(workspace, 'workspace', 'name'),
      at(workspace, 'workspace', 'team', '1'),
    ],
    [
      200,
      { person: danaAsOwner },
      { person: danaAsOwner, ways: ['name'], empty: false },
      'Demo',
      { id: 'pm-1', name: 'Dana', email: nameEmail('Dana') },
    ],
  );
});

test("AC3: a name never reaches another name's workspace, its plan, money, people or settings, even asked for it", async () => {
  const browser = await copyOnHosts();
  await entering(browser, 'Ola');
  await entering(browser, 'Dana');
  const asking = browser(cookiesOf('Dana', 'workspace-2'));
  const paths = ['/api/plan', '/api/rates', '/api/members', '/api/workspace', '/api/settings'];
  const answers = await Promise.all(paths.map((path) => asking({ path })));
  const put = await asking({ method: 'PUT', path: '/api/workspace', body: { name: 'Taken' } });
  const own = await browser(cookiesOf('Dana', 'made-1'))({ path: '/api/plan' });
  const refused = { error: 'You are not in this workspace' };
  assert.deepEqual(
    [answers.map(([status, answer]) => [status, answer]), [put[0], put[1]], own[0]],
    [paths.map(() => [403, refused]), [403, refused], 200],
  );
});

test("the session lists the copy's names, as first spelt, to a browser not signed in on its own machine", async () => {
  const browser = await copyOnHosts();
  for (const name of ['Ola', 'Dana', 'OLA']) await entering(browser, name);
  assert.deepEqual(await browser()({ path: '/api/session' }), [
    401,
    { error: 'Enter first', ways: ['name'], empty: false, names: ['Ola', 'Dana'] },
    [],
  ]);
});

/** The names the session lists to a browser that entered none. */
async function listedTo(browser: () => Browser): Promise<unknown> {
  return at((await browser()({ path: '/api/session' }))[1], 'names');
}

test('a name whose owner deletes its workspace leaves the sign-in list, and typed again it gets a new demo', async () => {
  const browser = await copyOnHosts();
  const [ola] = await entering(browser, 'Ola');
  await entering(browser, 'Dana');
  const [status] = await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Demo' } });
  const left = await listedTo(browser);
  const [again] = await entering(browser, 'Ola');
  const [, workspace] = await again({ path: '/api/workspace' });
  assert.deepEqual(
    [status, left, await listedTo(browser), at(workspace, 'workspace', 'name')],
    [204, ['Dana'], ['Dana', 'Ola'], 'Demo'],
  );
});

test('a browser still holding a deleted name is asked to enter, and does not put the name back on the list', async () => {
  const browser = await copyOnHosts();
  const [ola] = await entering(browser, 'Ola');
  await entering(browser, 'Dana');
  await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Demo' } });
  const [status] = await browser(cookiesOf('Ola', 'workspace-2'))({ path: '/api/session' });
  assert.deepEqual([status, await listedTo(browser)], [401, ['Dana']]);
});

test('a delete refused for another name keeps the workspace and the name on the list', async () => {
  const browser = await copyOnHosts();
  const [ola] = await entering(browser, 'Ola');
  const [refused] = await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Other' } });
  const [opened] = await ola({ path: '/api/workspace' });
  assert.deepEqual([refused, opened, await listedTo(browser)], [422, 200, ['Ola']]);
});

test('a delete that fails in the store keeps the workspace and the name on the list', async () => {
  const browser = await copyOnHosts(new Error('the database is gone'));
  const [ola] = await entering(browser, 'Ola');
  const [failed] = await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Demo' } });
  const [opened] = await ola({ path: '/api/workspace' });
  assert.deepEqual([failed, opened, await listedTo(browser)], [500, 200, ['Ola']]);
});
