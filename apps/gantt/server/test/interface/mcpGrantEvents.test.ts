// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A push stream of the plan's events outlives no credential: every check of a client's stream reads its grant and its
 * token again, and a revoked grant or an expired token ends the stream with the SDK's `forbidden`, as a key replaced or
 * removed ends one that holds the workspace's key.
 *
 * @remarks
 * Through the SDK's own client over the app without a socket. The client is let in as the tests of the authorization
 * server let it in (`test/authorizing.ts`): its access token is `secret-2`, its grant `client-2`. A push stream looks
 * every half a minute, a wait the tests skip. On this copy without sign-in a grant that names nobody reads with the
 * owner's access, its one person.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { EventsError } from '@modelcontextprotocol/server/ext/events';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { z } from 'zod';
import { app, CALLED, type Fetch } from '../agent.ts';
import { eventsClient } from '../asking.ts';
import { allowedOver, authorizingApp, callWith, exchangeFields, readCall, tokenRequest } from '../authorizing.ts';
import { endByNextLook, skipWaits } from '../following.ts';
import { makeKeySet, MemoryAgentKeys } from '../agentKeys.ts';

beforeEach(skipWaits);

afterEach(() => {
  vi.useRealTimers();
});

/** The refusal a stream ends with once its credential no longer holds. */
const ENDED = {
  kind: 'forbidden',
  message:
    'This client may no longer follow the plan: its grant was revoked, its token expired, or the person who allowed it left',
};

/** The error a push stream of `milestone.late` ends with after `change` runs while it is open. */
async function streamEndedBy(fetch: Fetch, token: string, change: () => Promise<unknown>): Promise<unknown> {
  const events = await eventsClient(fetch, token);
  const stream = await events.subscribe({ name: 'milestone.late', delivery: 'push' });
  await change();
  return endByNextLook(stream);
}

/** A client let in with read rights, its access token `secret-2`, and the parts behind the app. */
async function letIn(): Promise<Awaited<ReturnType<typeof authorizingApp>>> {
  const made = await authorizingApp();
  await allowedOver(made.fetch, 'read');
  await made.fetch(tokenRequest(exchangeFields()));
  return made;
}

/** The kind and message of what ended a stream. */
function told(ended: unknown): [string, string] {
  assert.ok(ended instanceof EventsError);
  return [ended.kind, ended.message];
}

test('a grant revoked while its push stream is open ends the stream at its next check', async () => {
  const { fetch, store } = await letIn();
  const ended = await streamEndedBy(fetch, 'secret-2', () => store.revokeGrant('client-2'));
  assert.deepEqual(told(ended), [ENDED.kind, ENDED.message]);
});

test('an access token that expires while its push stream is open ends the stream', async () => {
  const { fetch, moment } = await letIn();
  const ended = await streamEndedBy(fetch, 'secret-2', () => {
    moment.at += 3600;
    return Promise.resolve();
  });
  assert.deepEqual(told(ended), [ENDED.kind, ENDED.message]);
});

test.for<[string, (keys: MemoryAgentKeys) => Promise<unknown>]>([
  ['replaced', (keys) => keys.replace(keyDigest('another'), makeKeySet(), 'mark-1')],
  ['removed', (keys) => keys.drop(makeKeySet().line, 'mark-1')],
])('a key %s while its push stream is open ends the stream', async ([, change]) => {
  const keys = new MemoryAgentKeys(keyDigest('k3y'));
  const fetch = await app(undefined, { agentKeys: keys });
  const ended = await streamEndedBy(fetch, 'k3y', () => change(keys));
  assert.deepEqual(told(ended), [ENDED.kind, ENDED.message]);
});

test('on a copy without sign-in, a grant that names nobody reads the money as the owner', async () => {
  const { fetch } = await letIn();
  const [, answer] = await readCall(await fetch(callWith('secret-2', 'read_payments')));
  const { result } = z.object({ result: CALLED.extend({ isError: z.boolean().optional() }) }).parse(answer);
  const payments = z
    .object({ payments: z.array(z.object({ id: z.string() })) })
    .parse(JSON.parse(result.content[0]?.text ?? '{}'));
  assert.deepEqual(
    [result.isError ?? false, payments.payments.map((payment) => payment.id)],
    [false, ['PL-1', 'PL-2', 'PL-5']],
  );
});
