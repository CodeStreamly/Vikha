// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each name entered on a copy on its own machine is a person of its own, over HTTP (#379): a name owns the workspace it
 * makes, which opens; a name never reaches another name's workspace, even when
 * its browser asks for it; the session lists the copy's names to any browser, on a local copy only; a name leaves that
 * list with its workspace, and with nothing less.
 *
 * @remarks
 * Called without a socket, as the router answers. The copy is empty, its workspaces in memory as the server holds them
 * (`test/naming.ts`), each served with its own plan, money, team and entry; the rest is the fixtures' (`serving.ts`).
 * Ola makes the demo that is the copy's first (`workspace-2`), Dana the one beside it (`made-1`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeApp } from '../../src/interface/http.ts';
import { openNamedCopy, servedOver } from '../naming.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makePersonNamed } from '../signingIn.ts';
import { browsing, makeNameCookie, type Browser } from '../switching.ts';

/**
 * The app over an empty copy on its own machine, each workspace served with its own parts, a delete failing with
 * `wipeFailure` when given; a browser that makes one.
 */
async function copyOnHosts(wipeFailure: Error | null = null): Promise<(kept?: Record<string, string>) => Browser> {
  const root = folder();
  const base = await services(root, new KeptReports());
  const named = await openNamedCopy();
  named.first.store.wipeFailure = wipeFailure;
  const served = servedOver(base, named);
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

/** Enter by this name, then make its workspace from the example, as the steps do: the browser, and that answer. */
async function owning(browser: () => Browser, name: string): Promise<readonly [Browser, number, unknown]> {
  const [own] = await entering(browser, name);
  const [status, body] = await own({
    method: 'POST',
    path: '/api/workspaces',
    body: { name: 'Demo', start: 'example' },
  });
  return [own, status, body];
}

test('AC2: a name owns the workspace it makes from the example, and it opens', async () => {
  const browser = await copyOnHosts();
  await owning(browser, 'Ola');
  const [dana, status, body] = await owning(browser, 'Dana');
  const [, workspace] = await dana({ path: '/api/workspace' });
  const danaAsOwner = { ...makePersonNamed({ name: 'Dana', member: 'pm-1' }), email: null };
  assert.deepEqual(
    [
      status,
      body,
      (await dana({ path: '/api/session' }))[1],
      at(workspace, 'workspace', 'name'),
      at(workspace, 'workspace', 'team', '1'),
    ],
    [
      201,
      { workspace: { id: 'made-1', name: 'Demo', address: 'demo-2' } },
      { person: danaAsOwner, ways: ['name'], empty: false, names: ['Ola', 'Dana'] },
      'Demo',
      { id: 'pm-1', name: 'Dana', email: nameEmail('Dana') },
    ],
  );
});

test("AC3: a name asking for another name's workspace never reaches its plan, money, people or settings", async () => {
  const browser = await copyOnHosts();
  await owning(browser, 'Ola');
  await owning(browser, 'Dana');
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
    { error: 'Enter first', ways: ['name'], empty: true, names: ['Ola', 'Dana'] },
    [],
  ]);
});

/** The names the session lists to a browser that entered none. */
async function listedTo(browser: () => Browser): Promise<unknown> {
  return at((await browser()({ path: '/api/session' }))[1], 'names');
}

test('a name whose owner deletes its workspace leaves the sign-in list; typed again it is in no workspace', async () => {
  const browser = await copyOnHosts();
  const [ola] = await owning(browser, 'Ola');
  await owning(browser, 'Dana');
  const [status] = await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Demo' } });
  const left = await listedTo(browser);
  const [again] = await entering(browser, 'Ola');
  const [, session] = await again({ path: '/api/session' });
  assert.deepEqual(
    [status, left, await listedTo(browser), at(session, 'reason')],
    [204, ['Dana'], ['Dana', 'Ola'], 'no-workspace'],
  );
});

test('a browser still holding a deleted name is asked to enter and puts no name back on the list', async () => {
  const browser = await copyOnHosts();
  const [ola] = await owning(browser, 'Ola');
  await owning(browser, 'Dana');
  await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Demo' } });
  const [status] = await browser(cookiesOf('Ola', 'workspace-2'))({ path: '/api/session' });
  assert.deepEqual([status, await listedTo(browser)], [401, ['Dana']]);
});

test('a delete refused for another name keeps the workspace and the name on the list', async () => {
  const browser = await copyOnHosts();
  const [ola] = await owning(browser, 'Ola');
  const [refused] = await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Other' } });
  const [opened] = await ola({ path: '/api/workspace' });
  assert.deepEqual([refused, opened, await listedTo(browser)], [422, 200, ['Ola']]);
});

test('a delete that fails in the store keeps the workspace and the name on the list', async () => {
  const browser = await copyOnHosts(new Error('the database is gone'));
  const [ola] = await owning(browser, 'Ola');
  const [failed] = await ola({ method: 'POST', path: '/api/workspace/delete', body: { name: 'Demo' } });
  const [opened] = await ola({ path: '/api/workspace' });
  assert.deepEqual([failed, opened, await listedTo(browser)], [500, 200, ['Ola']]);
});
