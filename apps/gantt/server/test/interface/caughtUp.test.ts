// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A request is judged by the workspace as it is kept, not as this server last read it: who lost their way in on another
 * server while this one was stopped and heard nothing is let in no more five seconds later, and an agent whose
 * workspace is gone neither.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { StoreAwayError } from '../../src/application/ports.ts';
import { authorized } from '../agent.ts';
import { sharedCopy, type SharedCopy } from '../sharedCopy.ts';
import { makeWorkspaceChanging, makeTeamToml, makeWorkspaceSettings } from '../workspaces.ts';

/** The copy whose server hears nothing of what another keeps, everyone let in once before. */
async function pausedCopy(): Promise<SharedCopy> {
  const copy = await sharedCopy();
  await copy.send('dana', ['GET', '/api/plan', 'workspace-1']);
  await copy.send('lee', ['GET', '/api/plan', 'lumen-1']);
  copy.store.isTelling = false;
  return copy;
}

/** Nobody on the team of Acme from now on, as another server kept it. */
async function teamEmptied({ store }: SharedCopy): Promise<void> {
  const held = await store.byId('workspace-1');
  const settings = { ...(held?.settings ?? makeWorkspaceSettings()), team: makeTeamToml({ person: [] }) };
  await store.change('workspace-1', makeWorkspaceChanging({ settings }));
}

test('a person taken off the team on another server is let into the first workspace no more five seconds later', async () => {
  const copy = await pausedCopy();
  const [before] = await copy.send('dana', ['GET', '/api/plan', 'workspace-1']);
  await teamEmptied(copy);
  copy.moment.at += 5;
  const [after] = await copy.send('dana', ['GET', '/api/plan', 'workspace-1']);
  assert.deepEqual([before, after], [200, 403]);
});

test('requests within five seconds ask the store once for a workspace, not once each', async () => {
  const copy = await pausedCopy();
  copy.moment.at += 5;
  const before = copy.store.questions;
  await Promise.all(Array.from({ length: 6 }, () => copy.send('dana', ['GET', '/api/plan', 'workspace-1'])));
  await copy.send('dana', ['GET', '/api/plan', 'workspace-1']);
  assert.equal(copy.store.questions - before, 1);
});

test('a store that is away answers a request 503, never by the workspace held', async () => {
  const copy = await pausedCopy();
  copy.moment.at += 5;
  copy.store.keepingOf = () => Promise.reject(new StoreAwayError('The database is away'));
  const [status] = await copy.send('dana', ['GET', '/api/plan', 'workspace-1']);
  assert.equal(status, 503);
});

test('an agent of a workspace deleted on another server is refused five seconds later', async () => {
  const copy = await pausedCopy();
  const agent = copy.agentOf('lumen');
  const before = (await agent(authorized('Bearer lumen-k3y'))).status;
  copy.store.beside.pop();
  copy.moment.at += 5;
  assert.deepEqual([before, (await agent(authorized('Bearer lumen-k3y'))).status], [200, 401]);
});

test('a person served from another workspace is judged by the copy’s first as it is kept too: each is asked about once', async () => {
  const copy = await pausedCopy();
  copy.moment.at += 5;
  const before = copy.store.questions;
  const [status] = await copy.send('lee', ['GET', '/api/plan', 'lumen-1']);
  assert.deepEqual([status, copy.store.questions - before], [200, 2]);
});

test('an agent of another workspace is judged by the copy’s first as it is kept too', async () => {
  const copy = await pausedCopy();
  copy.moment.at += 5;
  const before = copy.store.questions;
  const { status } = await copy.agentOf('lumen')(authorized('Bearer lumen-k3y'));
  assert.deepEqual([status, copy.store.questions - before], [200, 2]);
});

test('the page’s own files are answered to whoever is not signed in while the store is away', async () => {
  const copy = await pausedCopy();
  const page = (): Promise<number> =>
    Promise.resolve(copy.app.request('http://127.0.0.1/')).then(({ status }) => status);
  const before = await page();
  copy.moment.at += 5;
  copy.store.keepingOf = () => Promise.reject(new StoreAwayError('The database is away'));
  assert.equal(await page(), before);
});
