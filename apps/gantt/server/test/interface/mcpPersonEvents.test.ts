// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan's events an AI client hears are those the person who allowed it may see now: a receipt the owner records
 * reaches the client of a person with the money right, and never the client of one without it.
 *
 * @remarks
 * Dana's client (`test/grantPeople.ts`, access token `secret-2`) resumes `payment.received` by push from the moment
 * before the owner, holding the workspace's key, records a receipt. A push stream reads what happened since its cursor
 * before it says it is active, and sends it right after; the grant is then revoked, so a stream that heard nothing
 * ends at its next check instead of waiting.
 */
import assert from 'node:assert/strict';
import type { EventSubscription } from '@modelcontextprotocol/client/ext/events';
import type { WorkspaceMember } from '@vikha/domain';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { tool } from '../agent.ts';
import { eventsClient } from '../asking.ts';
import { makeAgentReceipt } from '../factories.ts';
import { endByNextLook, firstOf, skipWaits, startNow } from '../following.ts';
import { danasClient, type DanasClient } from '../grantPeople.ts';

beforeEach(skipWaits);

afterEach(() => {
  vi.useRealTimers();
});

/** Dana's client, kept as `dana` says, resuming the receipts from before the owner records one. */
async function resumedAfterReceipt(
  dana: Partial<WorkspaceMember> | undefined,
): Promise<{ readonly client: DanasClient; readonly resumed: EventSubscription }> {
  const client = await danasClient('read', dana === undefined ? {} : { dana });
  const cursor = await startNow(await eventsClient(client.fetch), 'payment.received');
  await tool(client.fetch, 'record_receipt', makeAgentReceipt());
  const danas = await eventsClient(client.fetch, 'secret-2');
  const resumed = await danas.subscribe({ name: 'payment.received', delivery: 'push', cursor });
  return { client, resumed };
}

test('a client allowed by a person with the money right hears the receipt the owner records', async () => {
  const { resumed } = await resumedAfterReceipt({ role: 'finance' });
  const [heard] = await firstOf(resumed);
  assert.deepEqual(
    [heard.eventId, heard.data['agent'], heard.data['summary']],
    ['payment.received:PL-1:0', 'Agent', 'received 100 EUR on 2026-12-02'],
  );
});

test('a client allowed by a member without the money right hears no receipt', async () => {
  const { client, resumed } = await resumedAfterReceipt(undefined);
  await client.store.revokeGrant('client-2');
  assert.equal(
    String(await endByNextLook(resumed)),
    'ProtocolError: This client may no longer follow the plan: its grant was revoked, its token expired, or the ' +
      'person who allowed it left',
  );
});
