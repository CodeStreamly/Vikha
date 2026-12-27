// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shop open in the vendored GanttApp itself, over a server in memory: its page is pressed and read, and a new plan
 * is drawn on it as the server has the tasks then.
 */
import * as React from 'react';
import { USUAL_WORK } from '@vikha/domain';
import type { WindowTask } from '../src/application/ownTaskChange.ts';
import { OwnTasksKeeper } from '../src/application/ownTasks.ts';
import { prepare } from '../src/domain/plan.ts';
import { mountPage } from '../src/presentation/ganttPage.ts';
import type { openDesignSystem } from './designSystem.ts';
import { makePageDeps } from './drawing.ts';
import { FakeOwnTasks, makeOpenedShop } from './ownTasks.ts';
import { makePressedPage, stretchBrowser } from './pressing.ts';
import { makeSignedInHere } from './signingIn.ts';

/** The shop on this address over a server holding these tasks. */
export async function openDrawnShop(
  design: Awaited<ReturnType<typeof openDesignSystem>>,
  address: string,
  items: readonly WindowTask[],
): Promise<{
  readonly page: Awaited<ReturnType<typeof makePressedPage>>;
  readonly server: FakeOwnTasks;
  /** Draw the plan as the server has it now. */
  readonly readAgain: () => Promise<void>;
}> {
  window.location.hash = `#/${address}`;
  const page = await makePressedPage(design);
  stretchBrowser();
  const server = new FakeOwnTasks(items, USUAL_WORK);
  const tasks = new OwnTasksKeeper(server);
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    onItemSave: (next, change) => tasks.save(next, change),
    onRefresh: () => Promise.resolve({ data: prepare(makeOpenedShop([...server.tasks.values()], USUAL_WORK).plan) }),
    hearing: [tasks],
    signedIn: makeSignedInHere(),
  });
  const readAgain = (): Promise<void> =>
    page.settled(() => {
      draw(makeOpenedShop([...server.tasks.values()], USUAL_WORK), {});
      return Promise.resolve();
    });
  await readAgain();
  return { page, server, readAgain };
}
