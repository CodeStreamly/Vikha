// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections of Acme open in the vendored GanttApp itself, over a server in memory: the clients are changed
 * by what the page hands GanttApp, and drawn as it takes them.
 */
import * as React from 'react';
import { USUAL_WORK } from '@vikha/domain';
import type { AwayChoice } from '../src/application/awayChoice.ts';
import { ConnectionsKeeper } from '../src/application/connections.ts';
import type { Connection } from '../src/application/ports.ts';
import { openClients } from '../src/presentation/connections.ts';
import { mountPage } from '../src/presentation/ganttPage.ts';
import { fakeConnections, makeSigning } from './connecting.ts';
import type { openDesignSystem } from './designSystem.ts';
import { makePageDeps } from './drawing.ts';
import { reporter } from './fixtures.ts';
import { makeOpenedShop } from './ownTasks.ts';
import { makePressedPage, stretchBrowser } from './pressing.ts';
import { makeSignedInHere, makeSwitcherHere, makeWorkspaceRow } from './signingIn.ts';

/** What a change is refused by, and the choice a sign-in brought back. */
interface Setup {
  readonly failure?: Error | null;
  readonly back?: AwayChoice | null;
}

/** The settings open. */
interface DrawnClients {
  readonly page: Awaited<ReturnType<typeof makePressedPage>>;
  /** Each choice left behind for a sign-in, with its way. */
  readonly left: readonly [string, AwayChoice][];
  /** What the server was asked after the first list. */
  readonly asked: () => string[];
}

/** Settings → Connections over these clients at the server, Acme open; what was asked of it and left behind is kept. */
export async function openDrawnClients(
  design: Awaited<ReturnType<typeof openDesignSystem>>,
  clients: readonly Connection[],
  { failure = null, back = null }: Setup = {},
): Promise<DrawnClients> {
  window.location.hash = '#/portfolio?settings=connections';
  const page = await makePressedPage(design);
  stretchBrowser();
  const [store, left] = [fakeConnections(clients, failure, 'changes'), [] as [string, AwayChoice][]];
  const redraw = (): void => {
    draw(makeOpenedShop([], USUAL_WORK), {});
  };
  const keeper = new ConnectionsKeeper(store, 'https://vikha.acme.example');
  const here = openClients(keeper, { reporter: reporter(), redraw, signing: makeSigning({ left: back }, left) });
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const switcher = makeSwitcherHere({ rows: [makeWorkspaceRow({ id: 'acme-1' })] });
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    connections: here.props,
    signedIn: makeSignedInHere({ switcher }),
  });
  await page.settled(() => here.opened);
  return { page, left, asked: () => store.calls.slice(1) };
}
