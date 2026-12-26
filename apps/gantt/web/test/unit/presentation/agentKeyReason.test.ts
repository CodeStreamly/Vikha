// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why an act on the agent key was not done, as its owner reads it (#417): the vendored rows pressed over what this page
 * gives them.
 *
 * @remarks
 * The reason stands over the key's row, which shows the key as it is by then.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { AgentKeyRefusedError } from '../../../src/application/agentKey.ts';
import { openAgentKey } from '../../../src/presentation/agentKey.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { reporter } from '../../fixtures.ts';
import { fakeKeys, makeKeptState, makeKeyState } from '../../keys.ts';
import { makePressedPage } from '../../pressing.ts';

/** What the rows say of a key changed meanwhile, in their own words. */
const SAID = /The key was changed elsewhere meanwhile\. Nothing was done/u;

const design = await openDesignSystem();

/** The server's words when the key is not the one the page saw. */
const CHANGED = 'The agent key was changed meanwhile, so nothing was done: try again to see it as it is now';

/** The key's rows drawn over this source, first read, and the page they are pressed on. */
async function makeRows(source: ReturnType<typeof fakeKeys>) {
  const page = await makePressedPage(design);
  const redraw = (): void => {
    const agentKey = part.props().agentKey ?? null;
    if (agentKey !== null) page.draw(createElement(design.AgentKeyRows, { agentKey }));
  };
  const part = openAgentKey({ source, workspace: 'acme-1', reporter: reporter(), redraw });
  await page.settled(() => part.opened);
  return page;
}

/** Refused, since the key is another by now. */
const refused = (): Promise<never> => Promise.reject(new AgentKeyRefusedError('changed', CHANGED));

void test('a first key refused, one being kept by then, says why over the key kept', async () => {
  const source = fakeKeys();
  const page = await makeRows(source);
  source.issue = refused;
  source.state = makeKeptState();
  await page.press('Issue a key');
  assert.match(page.words(), SAID);
  assert.match(page.words(), /Replace the key.*Remove the key/u);
});

void test('a replacement refused, the key being gone by then, says why, and a first one can be issued', async () => {
  const source = fakeKeys(makeKeptState());
  const page = await makeRows(source);
  source.replace = refused;
  source.state = makeKeyState();
  await page.press('Replace the key');
  await page.press('Replace the key');
  assert.match(page.words(), SAID);
  assert.match(page.words(), /Issue a key/u);
});

void test('an answer that never came is said as that, though the key was made', async () => {
  const source = fakeKeys();
  const page = await makeRows(source);
  source.issue = () => {
    source.state = makeKeptState();
    return Promise.reject(new TypeError('Failed to fetch'));
  };
  await page.press('Issue a key');
  assert.match(page.words(), /The server did not answer, so it is not known whether this was done/u);
});

for (const [kind, said] of [
  ['notOwner', /No key was issued\. You are not this workspace’s owner/u],
  ['gone', /This workspace was deleted meanwhile/u],
] as const) {
  void test(`an act refused as ${kind} says why`, async () => {
    const source = fakeKeys();
    const page = await makeRows(source);
    source.issue = () => Promise.reject(new AgentKeyRefusedError(kind, 'No'));
    await page.press('Issue a key');
    assert.match(page.words(), said);
  });
}
