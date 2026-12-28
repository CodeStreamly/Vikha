// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An AI client's grant carries the person who allowed it, and its agent reads and does only what that person may now:
 * the plan narrowed as the page narrows it for them, each tool refused beyond their rights, a change to their rights
 * holding at the next call, and their leaving stopping the client at once.
 *
 * @remarks
 * Dana signs in and allows the Acme Agent (`test/grantPeople.ts`); its access token is `secret-2`. Nadia owns the copy
 * unless a test makes Dana its owner. The plan is the fixtures' (its one payment, of project `acmewebsite`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeUnaddressedRow } from '../lettingIn.ts';
import { z } from 'zod';
import { CALLED } from '../agent.ts';
import { authorizeQuery, callWith, read, readCall, toCopy, toolsWith } from '../authorizing.ts';
import { makeAgentCost, makeAgentReceipt, makeEmail, makeGrantPerson } from '../factories.ts';
import type { Services } from '../../src/interface/services.ts';
import { makeSignedIn } from '../signingIn.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** A tool's answer as the client reads it. */
const ANSWER = z.object({ result: CALLED.extend({ isError: z.boolean().optional() }) });

/** A tool's answer to Dana's client: whether it is an error, and its text. */
async function called(
  client: DanasClient,
  name: string,
  args: Readonly<Record<string, unknown>> = {},
): Promise<[boolean, string]> {
  const [, answer] = await readCall(await client.fetch(callWith('secret-2', name, args)));
  const { result } = ANSWER.parse(answer);
  return [result.isError === true, result.content[0]?.text ?? ''];
}

/** Which of the plan's money parts the tool (`read_plan` unless given) gives Dana's client. */
async function moneyRead(client: DanasClient, name = 'read_plan'): Promise<string[]> {
  const [, text] = await called(client, name);
  const plan = z.object({ plan: z.record(z.string(), z.unknown()) }).parse(JSON.parse(text)).plan;
  return ['payments', 'finance', 'paymentsAsOf', 'unplaced', 'costs'].filter((part) => part in plan);
}

/** The plan's use cases over the fixtures, a refresh pulling the plan as last built, as a tracker that answers does. */
async function pulling(): Promise<Services['plan']> {
  const { plan } = await services(folder(), new KeptReports());
  return Object.assign(plan, { refresh: () => plan.last() });
}

test('a client allowed by a member without the money right reads the plan without money and no payments', async () => {
  const client = await danasClient('propose', { swapped: { plan: await pulling() } });
  assert.deepEqual(
    [
      ...[await moneyRead(client), await moneyRead(client, 'refresh_plan'), await called(client, 'read_payments')],
      ...[await called(client, 'read_costs'), await called(client, 'read_rate', RATE)],
    ],
    [
      [],
      [],
      [true, 'The person who allowed this client may not view the money of this workspace'],
      [true, 'The person who allowed this client may not view the money of this workspace'],
      [true, 'The person who allowed this client may not view the money of this workspace'],
    ],
  );
});

/** A rate the tool is asked for. */
const RATE = { date: '2026-12-01', currency: 'EUR' };

test('the person given the money right later, her client reads the money at its next call', async () => {
  const client = await danasClient('read');
  await client.setDana({ role: 'finance' });
  assert.deepEqual(await moneyRead(client), ['payments', 'finance', 'paymentsAsOf', 'unplaced', 'costs']);
});

/** The refusal of a client whose person is not in the workspace, or was never recorded. */
const LEFT = [
  401,
  'invalid_token',
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again',
];

/** The status of the client's next call, and the error and the reason its challenge names. */
async function nextCall(client: DanasClient): Promise<unknown[]> {
  const answer = await client.fetch(toolsWith('secret-2'));
  const named = /error="([^"]*)", error_description="([^"]*)"/.exec(answer.headers.get('WWW-Authenticate') ?? '');
  return [answer.status, ...(named?.slice(1) ?? [])];
}

test('once the person who allowed a client leaves the workspace, its next call is refused as unauthorized', async () => {
  const client = await danasClient('read');
  await client.setDana({ state: 'left' });
  assert.deepEqual(await nextCall(client), LEFT);
});

test('on a copy with sign-in, a client whose grant names nobody is refused as unauthorized until allowed again', async () => {
  const client = await danasClient('read');
  const grant = client.store.grants.get('client-2');
  assert.ok(grant !== undefined);
  client.store.grants.set('client-2', { ...grant, person: null });
  assert.deepEqual(await nextCall(client), LEFT);
});

test('a client that may propose records nothing beyond its person: no money, no update', async () => {
  const client = await danasClient('propose');
  assert.deepEqual(
    [
      await called(client, 'record_receipt', makeAgentReceipt()),
      await called(client, 'record_cost', makeAgentCost()),
      await called(client, 'start_update', { version: '9.0.0' }),
    ],
    [
      [true, 'The person who allowed this client may not edit the money of this workspace'],
      [true, 'The person who allowed this client may not edit the money of this workspace'],
      [true, 'The person who allowed this client may not edit the settings of this workspace'],
    ],
  );
});

test('a receipt on a payment of a project its person does not see is not found', async () => {
  const dana = { role: 'finance' as const, access: { areas: { money: 'edit' as const }, projects: ['elsewhere'] } };
  const client = await danasClient('propose', { dana });
  const refused = 'No payment «PL-1» among those that may be seen';
  assert.deepEqual(await called(client, 'record_receipt', makeAgentReceipt()), [true, refused]);
});

test('what the client of the owner records says on whose behalf, and Connections names who allowed it', async () => {
  const client = await danasClient('propose', { owner: makeEmail() });
  const [, text] = await called(client, 'record_cost', makeAgentCost());
  const [, listed] = await read(await client.fetch(fromDana(toCopy('/api/connections'))));
  const kept = z.object({ cost: z.object({ log: z.array(z.record(z.string(), z.string())) }) });
  const [line] = kept.parse(JSON.parse(text)).cost.log;
  const allowedBy = z.object({ clients: z.array(z.object({ allowedBy: z.unknown() })) }).parse(listed);
  assert.deepEqual(
    [line?.['by'], line?.['agent'], line?.['summary'], allowedBy.clients[0]?.allowedBy],
    ['dev-1', 'Agent', 'added Design seats', makeGrantPerson()],
  );
});

test('what the client of a member records is in her name, whoever it says it acts for', async () => {
  const client = await danasClient('propose', { dana: { role: 'finance' } });
  const [, text] = await called(client, 'record_receipt', makeAgentReceipt({ by: 'pm-1' }));
  const kept = z.object({ payment: z.object({ log: z.array(z.object({ by: z.string() })) }) });
  assert.deepEqual(
    kept.parse(JSON.parse(text)).payment.log.map((entry) => entry.by),
    ['dev-1'],
  );
});

test('a member may answer the consent window: what it asks is shown to her, not refused', async () => {
  const client = await danasClient('read');
  const asked = await read(await client.fetch(fromDana(toCopy(`/mcp/consent?${authorizeQuery()}`))));
  const workspaces = [{ id: 'workspace-1', name: 'Acme' }];
  const { name, email } = makeSignedIn();
  const places = [makeUnaddressedRow({ email, person: null, role: 'member', rights: 'read' })];
  assert.deepEqual(asked, [
    200,
    { client: { name: 'Acme Agent' }, person: { name, email }, workspaces, workspace: 'workspace-1', places },
  ]);
});

test('a client allowed by one who may not see the chart reads no plan and pulls none', async () => {
  const client = await danasClient('propose', { dana: { access: { areas: { chart: 'none' } } } });
  assert.deepEqual(
    [await called(client, 'read_plan'), await called(client, 'refresh_plan')],
    [
      [true, 'The person who allowed this client may not view the chart of this workspace'],
      [true, 'The person who allowed this client may not view the chart of this workspace'],
    ],
  );
});

test('a client of a person limited to other projects reads none of their payments', async () => {
  const client = await danasClient('read', { dana: { role: 'finance', access: { projects: ['elsewhere'] } } });
  assert.deepEqual(await called(client, 'read_payments'), [false, '{"payments":[],"unplaced":[]}']);
});

test('the person is named by the email of their sign-in in lower case, as the workspace knows them', async () => {
  const client = await danasClient('read', { owner: makeEmail(), signedIn: { email: makeEmail().toUpperCase() } });
  const [, listed] = await read(await client.fetch(fromDana(toCopy('/api/connections'))));
  const list = z.object({ clients: z.array(z.object({ allowedBy: z.unknown(), places: z.unknown() })) });
  const [{ allowedBy, places } = {}] = list.parse(listed).clients;
  assert.deepEqual([allowedBy, Array.isArray(places)], [makeGrantPerson(), true]);
});

test('who allowed a client is told only to one who may see the people of the workspace', async () => {
  const client = await danasClient('read', { dana: { access: { areas: { settings: 'edit', people: 'none' } } } });
  const list = z.object({ clients: z.array(z.record(z.string(), z.unknown())) });
  const listed = async (): Promise<unknown> => {
    const [, answer] = await read(await client.fetch(fromDana(toCopy('/api/connections'))));
    return list.parse(answer).clients.map(({ name, allowedBy }) => [name, allowedBy]);
  };
  const hidden = await listed();
  await client.setDana({ access: { areas: { settings: 'edit' } } });
  assert.deepEqual([hidden, await listed()], [[['Acme Agent', undefined]], [['Acme Agent', makeGrantPerson()]]]);
});

test("who the copy's owner is in the tracker is read by the owner's client only, and only with the chart", async () => {
  const [hidden, member] = [
    await danasClient('read', { dana: { access: { areas: { chart: 'none' } } } }),
    await danasClient('read'),
  ];
  assert.deepEqual(
    [await called(hidden, 'read_tracker_match'), await called(member, 'read_tracker_match')],
    [
      [true, 'The person who allowed this client may not view the chart of this workspace'],
      [true, "Only the copy's owner, who entered it by name, says who they are in the tracker"],
    ],
  );
});
