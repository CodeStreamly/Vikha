// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save that was kept is answered as kept though something beside it failed then, where its answer does without that:
 * the failure is reported, and nobody asks for the save again.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { makeApp } from '../../src/interface/http.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import { awayAfter } from '../awayAfter.ts';
import { openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { HostBrowser } from '../hostBrowser.ts';
import { makeInvitee } from '../inviting.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEntry, MemoryEnteredNames } from '../naming.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp, sendingAsDana } from '../signedIn.ts';
import { browsing, MemorySwitcherWorkspaces } from '../switching.ts';

/** What was reported: each failure in words, and what was being done. */
const reportedIn = ({ reports }: KeptReports): unknown[] => reports.map(([error, about]) => [String(error), about]);

/** What a database that is away is reported as, at this. */
const awayAt = (action: string): unknown[] => ['Error: The database is away', { action }];

/** Dana's copy, a browser signed in there, the names it was entered by, and what it reports. */
async function danaDeleting() {
  const [names, reporter] = [new MemoryEnteredNames(), new KeptReports()];
  const entry = makeEntry((await openCopy()).copy, names);
  const { app, memory, identities } = await makeSignedInApp(makeEmail(), undefined, { swapped: { entry, reporter } });
  const browser = new HostBrowser(app);
  browser.keep('127.0.0.1', ['vikha_access=access-1; Path=/']);
  return { browser, copy: memory.copy, reporter, fails: { names, identities } };
}

/** What fails once the workspace is gone, and what is reported then. */
const LEAVING: readonly [
  string,
  (dana: Awaited<ReturnType<typeof danaDeleting>>) => readonly [object, string],
  string,
][] = [
  [
    'the name they entered by could not be forgotten',
    ({ fails }) => [fails.names, 'drop'],
    'forget who deleted a workspace',
  ],
  [
    'their session could not be ended',
    ({ fails }) => [fails.identities, 'end'],
    'end the session of who deleted a workspace',
  ],
];

test.each(LEAVING)('who deleted their workspace is told so and let out though %s', async (_what, failing, action) => {
  const dana = await danaDeleting();
  const { browser, copy, reporter } = dana;
  awayAfter([copy, 'remove'], failing(dana));
  const asked = { method: 'POST', body: { name: 'Acme', tell: 'last' } };
  const { status, body } = await browser.ask('http://127.0.0.1/api/workspace/delete', asked);
  assert.deepEqual([status, body, browser.names('127.0.0.1')], [200, { last: true }, []]);
  assert.deepEqual([copy.isEmpty(), reportedIn(reporter)], [true, [awayAt(action)]]);
});

test('a workspace made is its maker’s though it could not be found again to keep their name in it', async () => {
  const [root, workspaces, reporter] = [folder(), new MemorySwitcherWorkspaces(), new KeptReports()];
  const base = await services(root, reporter);
  const served = { ...oneWorkspace(base), switcher: new WorkspaceSwitcher(workspaces) };
  const browser = browsing(makeApp(base, { static: root, hosts: new Set() }, served));
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  awayAfter([workspaces, 'make'], [served, 'forPerson']);
  const body = { name: 'Studio', person: { name: 'Ola Berg', picture: null } };
  const [status] = await browser({ method: 'POST', path: '/api/workspaces', body });
  assert.deepEqual([status, workspaces.made.length], [201, 1]);
  assert.deepEqual(reportedIn(reporter), [awayAt('keep the name and photo of who made a workspace')]);
});

test('who invites a person is given the link though the roles could not be read after it was made', async () => {
  const members = new MemoryMembers();
  const send = sendingAsDana(await makeSignedInApp(makeEmail(), members));
  awayAfter([members, 'change'], [members.roles, 'kept']);
  const [status, answer] = await send('/api/invitations', 'POST', JSON.stringify(makeInvitee()));
  const { link } = z.object({ link: z.string() }).parse(answer);
  assert.deepEqual([status, link.includes('/invite'), members.changes.length], [201, true, 1]);
});
