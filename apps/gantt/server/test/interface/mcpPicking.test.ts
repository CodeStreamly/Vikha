// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project of the tracker's picked over MCP (#729): offered and made by the page's own rules and rights.
 *
 * @remarks
 * The workspace reads Acme's website, and Lumen Works's app is still to pick (`test/picking.ts`).
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { makePicking, pickerOf, type Picking } from '../picking.ts';
import { AGREED } from '../taskingAgent.ts';
import { callerOf, type Calling } from '../workingAgent.ts';
import { makeWorkspaceSecrets } from '../workspaces.ts';

/** Calls the tools for Dana over this workspace, Dana a manager unless given. */
async function callsOver(picking: Picking, dana?: Partial<WorkspaceMember>): Promise<Calling> {
  return callerOf(await pickerOf(picking, dana));
}

test('AC3: an agent reads the tracker’s projects as the page does and makes one of them, in its person’s name', async () => {
  const picking = await makePicking();
  const call = await callsOver(picking);
  const projects = [
    { key: 'ACME', name: 'Acme Website', taken: true },
    { key: 'LUM', name: 'Lumen App', taken: false },
  ];
  assert.deepEqual(await call('read_tracker_projects'), [false, { account: 'Pat Lee', projects }]);
  const [isError, answer] = await call('create_project', { tracker: 'lum', ...AGREED });
  const { project } = z.object({ project: z.object({ name: z.string(), trackerProject: z.unknown() }) }).parse(answer);
  assert.deepEqual(
    [isError, project],
    [false, { name: 'Lumen App', trackerProject: { key: 'LUM', name: 'Lumen App' } }],
  );
  const step = picking.memory.projects.known[0]?.log?.[0];
  assert.deepEqual([step?.by, step?.agent, step?.comment], ['dev-1', 'Agent', 'agreed']);
  assert.equal(picking.memory.store.log.at(-1)?.comment, 'agreed');
});

test.each([
  ['a start', { start: '2026-12-07' }],
  ['a deadline', { deadline: '2027-02-26' }],
])('AC3: an agent that gives a project of the tracker’s %s is told where its dates come from', async (_what, day) => {
  const picking = await makePicking();
  const answer = await (await callsOver(picking))('create_project', { tracker: 'LUM', ...day, ...AGREED });
  const said = 'The dates of a project of the tracker come from there: leave start and deadline out';
  assert.deepEqual([answer, picking.jira.asked], [[true, said], []]);
});

test('AC6: an agent of who makes no projects gets neither the list nor a project', async () => {
  const picking = await makePicking();
  const call = await callsOver(picking, { role: 'member' });
  const refused = [true, 'Only the owner and the managers of this workspace make projects'];
  assert.deepEqual(
    [await call('read_tracker_projects'), await call('create_project', { tracker: 'LUM', ...AGREED })],
    [refused, refused],
  );
  assert.deepEqual(picking.jira.asked, []);
});

test('AC4: an agent is told that no tracker is connected, and where one is', async () => {
  const picking = await makePicking({ draft: { secrets: makeWorkspaceSecrets({ trackerToken: '' }) } });
  assert.deepEqual(await (await callsOver(picking))('read_tracker_projects'), [
    true,
    'No tracker is connected to this workspace: its address, account and token are set in the settings',
  ]);
});

test('AC2: an agent that says neither a name nor a project of the tracker’s makes nothing', async () => {
  const picking = await makePicking();
  assert.deepEqual(await (await callsOver(picking))('create_project', AGREED), [
    true,
    'a name takes 1 to 200 characters',
  ]);
  assert.deepEqual(picking.memory.projects.known, []);
});
