// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The window of a new project in the vendored GanttApp itself: where its tasks are kept, and the
 * projects of Jira its account sees to pick one from.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import { USUAL_WORK } from '@vikha/domain';
import { saveProject } from '../../../src/application/projects.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { makeOpenedShop } from '../../ownTasks.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();

/** Jira's projects as the server lists them: Acme's website taken, by one the person sees, and Lumen Works's app. */
const OFFERED = {
  account: 'Pat Lee',
  projects: [
    { key: 'ACME', name: 'Acme Website', taken: true, project: 'Acme Shop' },
    { key: 'LUM', name: 'Lumen App', taken: false },
  ],
};

/** The window of a new project, whose workspace has its tasks from Jira or not, over a store that keeps none. */
async function openNew(connected: boolean, offered: () => Promise<typeof OFFERED> = () => Promise.resolve(OFFERED)) {
  window.location.hash = '#/payments?item=prj%3Anew';
  const page = await makePressedPage(design);
  stretchBrowser();
  const localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  Object.assign(window, { localStorage });
  const asked: string[] = [];
  const refused = (said: string): Promise<never> => Promise.reject(new Error(`asked ${String(asked.push(said))}`));
  const store = { offered, add: () => refused('add'), rename: () => refused('rename'), give: () => refused('give') };
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    onProjectSave: (project, change) => saveProject(store, project, change),
    onJiraProjects: offered,
    signedIn: makeSignedInHere({ newProjects: true }),
  });
  const shop = makeOpenedShop([], USUAL_WORK);
  await page.settled(() => {
    draw(connected ? shop : { ...shop, connected: false }, {});
    return Promise.resolve();
  });
  return { page, asked };
}

/** Press «Create the project» with none of Jira's chosen: it is asked for, nothing is sent, and the window is left. */
async function leaveUnmade({ page, asked }: Awaited<ReturnType<typeof openNew>>): Promise<void> {
  await page.press('Create the project');
  assert.match(page.words(), /Choose a Jira project\./u);
  assert.deepEqual(asked, []);
  await page.leave();
}

void test('#729 AC3: with Jira connected its projects are offered as its account sees them, and nothing is made before one is chosen', async () => {
  const opened = await openNew(true);
  const { page } = opened;
  await page.press('Together with Jira');
  assert.match(page.words(), /These are the projects open in Jira to Pat Lee\./u);
  assert.match(page.words(), /Jira projectChoose a project.*The start and the deadline come from Jira/u);
  await leaveUnmade(opened);
});

void test('#729 AC3: why Jira’s projects cannot be read is said in the server’s words, and nothing is made without one', async () => {
  const opened = await openNew(true, () => Promise.reject(new Error('The tracker did not answer. Try again')));
  const { page } = opened;
  await page.press('Together with Jira');
  assert.match(page.words(), /Could not read Jira: The tracker did not answer\. Try again/u);
  await leaveUnmade(opened);
});

void test('#729 AC4: with no Jira the tasks are kept in Vikha from the start, and the other choice says who connects it', async () => {
  const { page, asked } = await openNew(false);
  assert.match(page.words(), /Start.*Deadline/u);
  await page.press('Together with Jira');
  assert.match(page.words(), /Jira can be connected by the workspace’s owner\./u);
  await page.press('Create the project');
  assert.deepEqual(asked, []);
  await page.leave();
});
