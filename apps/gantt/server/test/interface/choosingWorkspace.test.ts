// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in at the copy's own address with more than one workspace (#388): none is opened by it, so the person picks
 * one; with a single workspace, at a workspace's own address or on the way to another page it is opened as before.
 *
 * @remarks
 * Called without a socket, each workspace at its address. Ola and Omar, entered by name, are in Acme (`workspace-1`) and
 * Quillbrook (`quill-1`), Nadia in Acme alone; Omar's account is in the workspaces a test says. The clock stands still,
 * so a later sign-in is made at a later second by hand.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { StoppedMoment } from '../access.ts';
import { ACME, enterAt, HOME, openAt, pickAt, QUILLBROOK, said, type HostBrowser } from '../hostBrowser.ts';
import { makeMembership } from '../switching.ts';
import { daysIn, signInAt, visiting, visitingAsOmar } from '../visiting.ts';

/** The cookie that says which workspace the browser has open. */
const OPEN = 'vikha_workspace';

/** Being in Acme, and in Quillbrook. */
const IN_BOTH = [makeMembership({ id: 'workspace-1' }), makeMembership({ id: 'quill-1', name: 'Quillbrook' })];

/** What the browser is told at the copy's own address: the workspaces listed, the open one, whether a cookie says so. */
async function toldAt(browser: HostBrowser): Promise<readonly [string[], unknown, boolean]> {
  const rows = said(await browser.ask(`${HOME}/api/workspaces`)).workspaces.map(({ name }) => name);
  return [rows, await openAt(browser, HOME), browser.names('vikha.local').includes(OPEN)];
}

/** Whom the session names at the copy's own address. */
async function nameAt(browser: HostBrowser): Promise<string | undefined> {
  return said(await browser.ask(`${HOME}/api/session`)).person?.name;
}

test('AC1: a name in two workspaces entered at the copy’s own address opens none and keeps no day', async () => {
  const { browser, workspaces } = await visiting();
  await enterAt(browser, HOME);
  assert.deepEqual([await toldAt(browser), daysIn(workspaces)], [[['Acme', 'Quillbrook'], null, false], []]);
});

test('AC1: a name entered again after a workspace was open is left with none open, to choose again', async () => {
  const { browser, workspaces } = await visiting();
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'quill-1');
  const before = await openAt(browser, HOME);
  await enterAt(browser, HOME);
  assert.deepEqual(
    [before, await toldAt(browser), daysIn(workspaces)],
    ['Quillbrook', [['Acme', 'Quillbrook'], null, false], [['quill-1', '2026-12-07']]],
  );
});

test('AC1: whoever signed in last is the one who chooses, whichever other sign-ins the browser keeps', async () => {
  const moment = new StoppedMoment();
  const { browser } = await visiting({ moment });
  const names: unknown[] = [];
  for (const name of ['Ola', 'Omar', 'Ola']) {
    moment.at += 1;
    await enterAt(browser, HOME, name);
    names.push([await nameAt(browser), await openAt(browser, HOME)]);
  }
  assert.deepEqual(names, [
    ['Ola', null],
    ['Omar', null],
    ['Ola', null],
  ]);
});

test('AC1: a person who signs in beside another whose workspace was open is the one named, and none is open', async () => {
  const moment = new StoppedMoment();
  const others = { [nameEmail('Nadia')]: [makeMembership({ id: 'workspace-1' })] };
  const { browser } = await visiting({ moment }, { others });
  await enterAt(browser, HOME, 'Nadia');
  const before = [await nameAt(browser), await openAt(browser, HOME)];
  moment.at += 1;
  await enterAt(browser, HOME, 'Omar');
  assert.deepEqual(
    [before, [await nameAt(browser), ...(await toldAt(browser))]],
    [
      ['Nadia', 'Acme'],
      ['Omar', ['Acme', 'Quillbrook'], null, false],
    ],
  );
});

test('AC1: with workspaces entered at their own addresses alone, the copy’s own goes on with the first sign-in kept, as before', async () => {
  const moment = new StoppedMoment();
  const { browser } = await visiting({ moment });
  await enterAt(browser, QUILLBROOK, 'Omar');
  moment.at += 1;
  await enterAt(browser, ACME, 'Ola');
  assert.deepEqual([await nameAt(browser), await openAt(browser, HOME)], ['Omar', 'Quillbrook']);
});

test('AC2: the workspace picked is opened, and its day kept', async () => {
  const { browser, workspaces } = await visiting();
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'quill-1');
  assert.deepEqual(
    [await openAt(browser, HOME), await nameAt(browser), daysIn(workspaces)],
    ['Quillbrook', 'Ola', [['quill-1', '2026-12-07']]],
  );
});

test('AC1: a name in two workspaces entered at one’s own address opens that one and keeps its day', async () => {
  const { browser, workspaces } = await visiting();
  await enterAt(browser, ACME);
  assert.deepEqual([await openAt(browser, ACME), daysIn(workspaces)], ['Acme', [['workspace-1', '2026-12-07']]]);
});

test('AC1: a name in one workspace opens it and keeps its day, as before', async () => {
  const others = { [nameEmail('Nadia')]: [makeMembership({ id: 'workspace-1' })] };
  const { browser, workspaces } = await visiting({}, { others });
  await enterAt(browser, HOME, 'Nadia');
  assert.deepEqual(
    [await toldAt(browser), daysIn(workspaces)],
    [[['Acme'], 'Acme', true], [['workspace-1', '2026-12-07']]],
  );
});

test('AC1: an account in two workspaces signed in at the copy’s own address goes to its start with none open', async () => {
  const { browser, workspaces } = await visitingAsOmar(IN_BOTH);
  const { to } = await signInAt(browser, HOME);
  assert.deepEqual([to, await toldAt(browser), daysIn(workspaces)], ['/', [['Acme', 'Quillbrook'], null, false], []]);
});

test('AC1: an account in one workspace opens it and keeps its day, as before', async () => {
  const { browser, workspaces } = await visitingAsOmar(IN_BOTH.slice(0, 1));
  const { to } = await signInAt(browser, HOME);
  assert.deepEqual(
    [to, await toldAt(browser), daysIn(workspaces)],
    ['/', [['Acme'], 'Acme', true], [['workspace-1', '2026-12-07']]],
  );
});

test('AC1: an account in two workspaces on the way to a view or another page has one opened for it, as before', async () => {
  const seen: unknown[] = [];
  for (const page of ['/#/people', '/workspace/delete']) {
    const { browser } = await visitingAsOmar(IN_BOTH);
    seen.push([(await signInAt(browser, HOME, page)).to, await openAt(browser, HOME)]);
  }
  assert.deepEqual(seen, [
    ['/#/people', 'Acme'],
    ['/workspace/delete', 'Acme'],
  ]);
});
