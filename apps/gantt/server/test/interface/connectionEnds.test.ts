// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What Settings → Connections ends goes no further on: not by a code that waits, not by another connection of the same
 * client, not by a subscription to its events in another workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { EventsClientExtension } from '@modelcontextprotocol/client/ext/events';
import { PlanEventsService } from '../../src/application/planEvents.ts';
import type { Fetch } from '../agent.ts';
import { eventsClient } from '../asking.ts';
import { openKeptCopy } from '../copying.ts';
import { startNow } from '../following.ts';
import { ACME, HOME, QUILLBROOK } from '../hostBrowser.ts';
import {
  endIn,
  IN_ACME,
  IN_QUILLBROOK,
  letIntoBoth,
  lettingIn,
  standing,
  toConnections,
  type LettingIn,
} from '../lettingIn.ts';
import { MemorySettings } from '../memorySettings.ts';
import { makeEmptyPlan } from '../planning.ts';

/** Both workspaces, as chosen. */
const BOTH = [IN_ACME, IN_QUILLBROOK];

/** Move the client of this grant. */
async function moved({ browser }: LettingIn, grant: string, body: unknown): Promise<number> {
  return (await toConnections(browser, { path: `/${grant}/places`, method: 'PUT', body })).status;
}

test.each([
  ['everywhere', '/client-2/everywhere', 400, []],
  ['in one workspace', '/client-2', 200, ['quill-1 read Ola']],
])(
  'AC6: ended %s, a client that holds a code from before is not brought back by it',
  async (_, path, status, stands) => {
    const { browser, allow, exchange, store } = await letIntoBoth();
    await allow(BOTH);
    await toConnections(browser, { path, method: 'DELETE' });
    assert.deepEqual([await exchange('secret-4'), standing(store)], [status, stands]);
  },
);

test('AC6: disconnected from all, the client is let in by no code of the person that waits, wherever it was for', async () => {
  const { browser, allow, exchange, store } = await lettingIn();
  await allow([IN_ACME]);
  await exchange();
  await allow([IN_QUILLBROOK], QUILLBROOK);
  await toConnections(browser, { path: '/client-2/everywhere', method: 'DELETE' });
  assert.deepEqual([await exchange('secret-4', QUILLBROOK), standing(store)], [400, []]);
});

test('AC6: a workspace taken out in Settings is not brought back by a code from before', async () => {
  const made = await letIntoBoth();
  await made.allow(BOTH);
  await moved(made, 'client-2', { workspaces: [IN_ACME], was: BOTH });
  assert.deepEqual([await made.exchange('secret-4'), standing(made.store)], [200, ['workspace-1 propose Ola']]);
});

test('AC5: added where the same client stands by another connection of the person, it stands there once', async () => {
  const made = await lettingIn();
  await made.allow([IN_ACME]);
  await made.exchange();
  await made.allow([IN_QUILLBROOK], QUILLBROOK);
  await made.exchange('secret-4', QUILLBROOK);
  const status = await moved(made, 'client-2', { workspaces: BOTH, was: [IN_ACME] });
  assert.deepEqual([status, standing(made.store)], [200, ['workspace-1 propose Ola', 'quill-1 read Ola']]);
});

/** The client's own calls, at this address: the copy's unless given. */
function callsOf({ fetch }: LettingIn, origin = HOME): Fetch {
  return (asked) => {
    const request = new Request(`${origin}/mcp`, asked);
    request.headers.set('Host', new URL(origin).host);
    return fetch(request);
  };
}

test('AC3: a subscription that names no workspace goes on in the one it was made in, and in no other', async () => {
  const made = await lettingIn();
  await made.allow([IN_ACME]);
  await made.exchange();
  const events = await eventsClient(callsOf(made), 'secret-2');
  const cursor = await startNow(events, 'milestone.late');
  const following = { name: 'milestone.late', delivery: 'poll', cursor } as const;
  await moved(made, 'client-2', { workspaces: BOTH, was: [IN_ACME] });
  await (await events.subscribe(following)).cancel();
  await moved(made, 'client-2', { workspaces: [IN_QUILLBROOK], was: BOTH });
  await assert.rejects(events.subscribe(following), {
    message:
      'This client does not work any more in the workspace this subscription follows: subscribe anew. ' +
      'It works in quillbrook ("Quillbrook").',
  });
});

/** The cursor of a subscription to the late milestones, made as said and ended. */
async function cursorAfter(
  events: EventsClientExtension,
  said: { readonly workspace?: string; readonly cursor?: string | null },
): Promise<string | null> {
  const { workspace, cursor = null } = said;
  const place = workspace === undefined ? {} : { arguments: { workspace } };
  const made = await events.subscribe({ name: 'milestone.late', delivery: 'poll', cursor, ...place });
  await made.cancel();
  return made.cursor;
}

test('AC3: a subscription follows the workspace it names, whichever its cursor was made in', async () => {
  const made = await letIntoBoth();
  const events = await eventsClient(callsOf(made), 'secret-2');
  const inAcme = await cursorAfter(events, { workspace: 'acme' });
  const cursor = await cursorAfter(events, { workspace: 'quillbrook', cursor: inAcme });
  await moved(made, 'client-2', { workspaces: [IN_QUILLBROOK], was: BOTH });
  assert.equal(await cursorAfter(events, { cursor }), cursor);
});

test('AC3: a client in several workspaces follows none when it names none, or one it is not in', async () => {
  const events = await eventsClient(callsOf(await letIntoBoth()), 'secret-2');
  const cursor = await cursorAfter(events, { workspace: 'acme' });
  await assert.rejects(cursorAfter(events, {}), { message: /^This client works in several workspaces: name one/u });
  await assert.rejects(cursorAfter(events, { workspace: 'lumen', cursor }), {
    message: /^This client does not work in the workspace "lumen"/u,
  });
});

test('AC3: called at a workspace’s own address, the client follows the events of that one and of no other', async () => {
  const made = await lettingIn();
  await made.allow([IN_ACME], ACME);
  await made.exchange('secret-1', ACME);
  await moved(made, 'client-2', { workspaces: BOTH, was: [IN_ACME] });
  const events = await eventsClient(callsOf(made, ACME), 'secret-2');
  const following = { name: 'milestone.late', delivery: 'poll' } as const;
  await (await events.subscribe({ ...following, arguments: { workspace: 'acme' } })).cancel();
  await assert.rejects(events.subscribe({ ...following, arguments: { workspace: 'quillbrook' } }), {
    message: /^This client does not work in the workspace "quillbrook"/u,
  });
});

test('AC3: let out of a workspace while the plan waited, a client follows it no more, though it works in another', async () => {
  const { copy } = await openKeptCopy();
  const waits: (() => void)[] = [];
  const plans = {
    last: async (waited?: () => Promise<void>) => {
      for (const meanwhile of waits) meanwhile();
      await waited?.();
      return { plan: makeEmptyPlan(), notes: [] };
    },
  };
  const { clock } = copy.parts();
  const planEvents = new PlanEventsService({ plans, copy, clock, settings: new MemorySettings() });
  const made = await lettingIn({}, { planEvents });
  await made.allow(BOTH);
  await made.exchange();
  const events = await eventsClient(callsOf(made), 'secret-2');
  const before = await cursorAfter(events, { workspace: 'acme' });
  waits.push(() => {
    endIn(made.store, 'workspace-1');
  });
  await assert.rejects(cursorAfter(events, { workspace: 'acme', cursor: before }), {
    message:
      'This client does not work any more in the workspace this subscription follows: subscribe anew. ' +
      'It works in quillbrook ("Quillbrook").',
  });
});
