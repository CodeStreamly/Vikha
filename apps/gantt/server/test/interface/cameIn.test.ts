// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day a person last came into a workspace (#388), kept by each way in: a name, an account, a switch, a workspace
 * made and a workspace's address opened for the first time; an open page read again keeps none.
 *
 * @remarks
 * Called without a socket, each workspace at its address. Ola, entered by name, owns Acme (`workspace-1`) and is in
 * Quillbrook (`quill-1`); Omar's account is in Acme. The workspaces are in memory (`test/switching.ts`), where the day
 * is 2026-12-07 until a test moves it. Joining by an invitation: `invitationAtAddress.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ACME, enterAt, HOME, openAt, pickAt, QUILLBROOK } from '../hostBrowser.ts';
import { KeptReports } from '../serving.ts';
import { makeMembership } from '../switching.ts';
import { daysIn, signInAt, visiting, visitingAsOmar } from '../visiting.ts';

/** Ola, who came in on 7 December and switched to Acme at the copy's own address, on this day. */
async function inAcme(today = '2026-12-07'): ReturnType<typeof visiting> {
  const visit = await visiting();
  await enterAt(visit.browser, HOME);
  await pickAt(visit.browser, HOME, 'workspace-1');
  visit.workspaces.today = today;
  return visit;
}

test('AC1: a name entered keeps the day in the workspace it opens, and in none it did not open', async () => {
  const { browser, workspaces } = await visiting();
  await enterAt(browser, ACME);
  assert.deepEqual(daysIn(workspaces), [['workspace-1', '2026-12-07']]);
});

test('AC1: a switch keeps the day in the workspace switched to', async () => {
  const { browser, workspaces } = await inAcme('2026-12-08');
  await pickAt(browser, HOME, 'quill-1');
  assert.deepEqual(daysIn(workspaces), [
    ['quill-1', '2026-12-08'],
    ['workspace-1', '2026-12-07'],
  ]);
});

test('AC1: a workspace made keeps the day its maker came into it', async () => {
  const { browser, workspaces } = await inAcme();
  await browser.ask(`${HOME}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  assert.deepEqual(daysIn(workspaces), [
    ['made-1', '2026-12-07'],
    ['workspace-1', '2026-12-07'],
  ]);
});

test('AC1: an address opened for the first time keeps the day there, and its page read again on a later day keeps none', async () => {
  const { browser, workspaces } = await inAcme('2026-12-08');
  await browser.ask(`${QUILLBROOK}/api/session`);
  workspaces.today = '2026-12-09';
  await browser.ask(`${QUILLBROOK}/api/session`);
  await browser.ask(`${ACME}/api/session`);
  assert.deepEqual(daysIn(workspaces), [
    ['quill-1', '2026-12-08'],
    ['workspace-1', '2026-12-07'],
  ]);
});

test('AC1: an account signing in at a workspace’s address keeps the day it came into it', async () => {
  const { browser, workspaces } = await visitingAsOmar([makeMembership({ id: 'workspace-1' })]);
  const { to } = await signInAt(browser, ACME);
  assert.deepEqual([to, daysIn(workspaces)], ['/', [['workspace-1', '2026-12-07']]]);
});

test('a day that cannot be kept is reported, and the person is in all the same', async () => {
  const reporter = new KeptReports();
  const { browser, workspaces } = await visiting({ reporter });
  workspaces.unkept = new Error('the database is away');
  const status = await enterAt(browser, ACME);
  assert.deepEqual(
    [status, await openAt(browser, ACME), reporter.reports],
    [200, 'Acme', [[workspaces.unkept, { action: 'keep the day a person came into a workspace' }]]],
  );
});
