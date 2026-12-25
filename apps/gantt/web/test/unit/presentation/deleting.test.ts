// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete in its settings over the plan (#464): whether it is the copy's last is read again as its ask is
 * opened, and shown as the server said it once it is deleted.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { ownerActsIn } from '../../../src/presentation/deleting.ts';
import { reporter } from '../../fixtures.ts';
import { fakeSession, fakeWorkspaceSource, makeWorkspaceRow } from '../../signingIn.ts';

/** An element inside these others, each named by its selector, as a press on it is heard. */
function makePressed(...around: string[]): { closest(selector: string): object | null } {
  return { closest: (selector) => (around.includes(selector) ? {} : null) };
}

/** The presses heard before the page's own parts hear them. */
const HEARD = 'hear click {"capture":true}';

/** The button that opens the ask, pressed. */
const ASK = makePressed('.vk-wsdel__row .vk-btn');

/** The owner's plan over Acme, the copy's last as it was read; listed so now, its delete telling `last` or failing. */
function makePlan(now: WorkspaceRow[] | Error, deleted: boolean | Error = false) {
  const [steps, seen]: [string[], ReturnType<typeof reporter>] = [[], reporter()];
  const heard: Parameters<Parameters<typeof ownerActsIn>[0]['document']['addEventListener']>[1][] = [];
  const window = {
    document: {
      addEventListener: (type: 'click', listener: (typeof heard)[number], options: object) => {
        steps.push(`hear ${type} ${JSON.stringify(options)}`);
        heard.push(listener);
      },
    },
  };
  const entered = new EnteredWorkspaces(fakeWorkspaceSource(now).source, [makeWorkspaceRow({ last: true })]);
  const lastShown = (): boolean | undefined => entered.rows()?.[0]?.last;
  const acts = ownerActsIn(window, entered, {
    workspace: { remove: () => (deleted instanceof Error ? Promise.reject(deleted) : Promise.resolve(deleted)) },
    session: fakeSession({ person: null, ways: ['google'], names: [] }),
    reporter: seen,
    go: (url) => void steps.push(`go ${url}`),
    redraw: () => void steps.push(`redraw, last: ${String(lastShown())}`),
  });
  const press = async (target: unknown): Promise<void> => {
    for (const listener of heard) listener({ target });
    await new Promise(setImmediate);
  };
  return { acts, press, steps, reports: seen.reports };
}

void test('#464: the ask pressed open says what the copy holds now, a workspace made since the page opened among it', async () => {
  const { press, steps } = makePlan([makeWorkspaceRow({ last: false })]);
  await press(ASK);
  assert.deepEqual(steps, [HEARD, 'redraw, last: false']);
});

void test('#464: a press anywhere else, or on nothing, reads nothing', async () => {
  const { press, steps, reports } = makePlan(new Error('unused'));
  for (const target of [makePressed(), makePressed('.vk-wsdel__inline'), { name: 'window' }, null]) await press(target);
  assert.deepEqual([steps, reports], [[HEARD], []]);
});

void test('#464: deleted, it is shown as the server said before the delete is answered', async () => {
  const { acts, steps } = makePlan(new Error('unused'), false);
  const drawn = await acts.remove({ id: 'ws-1', name: 'Acme' }).then(() => steps.length);
  assert.deepEqual([drawn, steps], [3, [HEARD, 'go /', 'redraw, last: false']]);
});

void test('a delete the server refuses is the ask’s to say, nothing drawn again', async () => {
  const { acts, steps, reports } = makePlan(new Error('unused'), new RequestRefusedError('Only the owner may'));
  await assert.rejects(acts.remove({ id: 'ws-1', name: 'Acme' }), /Only the owner may/u);
  assert.deepEqual([steps, reports], [[HEARD], []]);
});
