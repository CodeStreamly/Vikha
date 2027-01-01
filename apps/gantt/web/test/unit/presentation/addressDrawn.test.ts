// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page opened at the address of a record before its plan came, in the vendored GanttApp itself over a browser whose
 * address can be read: the record opens once the plan is in, a task by a key it had before too.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import { USUAL_WORK } from '@vikha/domain';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { atItsAddress } from '../../../src/presentation/openedAddress.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();

/** Let the browser's address be written, and tell the page of another one, as a browser does. */
function openBrowser(hash: string): void {
  const events = new EventTarget();
  const goTo = (_state: unknown, _unused: string, url: string): void => {
    window.location.hash = url;
  };
  window.location.hash = hash;
  Object.assign(window, {
    history: { replaceState: goTo, pushState: goTo },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
}

/** The page opened at this address while its plan loads, then with the plan of the shop, which says nothing of the money. */
async function openAt(hash: string) {
  const page = await makePressedPage(design);
  stretchBrowser();
  openBrowser(hash);
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const root = { createRoot: () => ({ render: page.draw }) };
  const deps = { ...makePageDeps({ ...host, ReactDOM: root }), signedIn: makeSignedInHere() };
  const draw = atItsAddress(window, mountPage(deps));
  const task = { ...makeOwnTask(), formerKeys: ['OLD-9'] };
  const opened = makeOpenedShop([task], USUAL_WORK);
  const settled = (act: () => void): Promise<void> =>
    page.settled(() => {
      act();
      return Promise.resolve();
    });
  await settled(() => {
    draw('loading', {});
  });
  const waiting = window.location.hash;
  await settled(() => {
    draw(opened, {});
  });
  return { page, waiting, settled };
}

void test('#729: a record in the address stays there while the plan loads, and is open once the plan is in', async () => {
  const { page, waiting } = await openAt('#/payments?item=AC-1');
  const items = [waiting, window.location.hash].map((hash) => new URLSearchParams(hash.split('?')[1]).get('item'));
  assert.deepEqual(items, ['AC-1', 'AC-1']);
  assert.match(page.words(), /AC-1 CheckoutCheckoutTo DoTask/u);
  await page.leave();
});

void test('AC7: a task asked for by a key it had before opens by its key of today, a link pressed later too', async () => {
  const { page, settled } = await openAt('#/payments?item=OLD-9');
  assert.match(window.location.hash, /item=AC-1/u);
  assert.match(page.words(), /AC-1 CheckoutCheckoutTo DoTask/u);
  await settled(() => {
    window.location.hash = '#/payments?item=OLD-9';
    window.dispatchEvent(new Event('hashchange'));
  });
  assert.match(page.words(), /AC-1 CheckoutCheckoutTo DoTask/u);
  await page.leave();
});

void test('#729: the form of a new payment opens on a plan that says nothing of the money', async () => {
  const { page } = await openAt('#/payments');
  await page.press('Add payment');
  assert.match(page.words(), /Write it down as it was agreed.*Amount by contract.*Currency.*USD.*Payment day/u);
  await page.leave();
});
