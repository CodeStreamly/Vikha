// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The window of a new project in the vendored GanttApp itself: where its tasks are kept, and what a person reads of a
 * project of Jira, which Vikha does not make one from.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import { USUAL_WORK } from '@vikha/domain';
import { saveProject } from '../../../src/application/projects.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { noJiraProjects } from '../../../src/presentation/savingProps.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { makeOpenedShop } from '../../ownTasks.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();

/** The window of a new project, whose workspace has its tasks from Jira or not, over a store that keeps none. */
async function openNew(connected: boolean) {
  window.location.hash = '#/payments?item=prj%3Anew';
  const page = await makePressedPage(design);
  stretchBrowser();
  const localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  Object.assign(window, { localStorage });
  const asked: string[] = [];
  const refused = (name: string): Promise<never> => Promise.reject(new Error(`asked ${String(asked.push(name))}`));
  const store = { add: () => refused('add'), rename: () => refused('rename') };
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    onProjectSave: (project, change) => saveProject(store, project, change),
    onJiraProjects: noJiraProjects,
    signedIn: makeSignedInHere({ newProjects: true }),
  });
  const shop = makeOpenedShop([], USUAL_WORK);
  await page.settled(() => {
    draw(connected ? shop : { ...shop, connected: false }, {});
    return Promise.resolve();
  });
  return { page, asked };
}

void test('#729: with Jira connected its projects are said to be chosen in the settings, and nothing is made without one', async () => {
  const { page, asked } = await openNew(true);
  await page.press('Together with Jira');
  assert.match(page.words(), /Could not read Jira: the projects Vikha reads from Jira are ticked in Settings → Jira/u);
  await page.press('Create the project');
  assert.match(page.words(), /Choose a Jira project\./u);
  assert.deepEqual(asked, []);
  await page.leave();
});

void test('#729: with no Jira the tasks are kept in Vikha from the start, and the other choice says who connects it', async () => {
  const { page, asked } = await openNew(false);
  assert.match(page.words(), /Start.*Deadline/u);
  await page.press('Together with Jira');
  assert.match(page.words(), /Jira can be connected by the workspace’s owner\./u);
  await page.press('Create the project');
  assert.deepEqual(asked, []);
  await page.leave();
});
