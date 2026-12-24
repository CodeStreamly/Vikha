// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Invitations over HTTP: the requests that invite, read a link and join, and which answers are the server's refusals. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvitationRefusedError } from '../../src/application/invitation.ts';
import { httpInvitations } from '../../src/infrastructure/httpInvitations.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';
import { LINK, makeInvitedMember, makeOpenInvitation } from '../inviting.ts';

/** What the server says a link opens; `over` changes some of it. */
function makeRead(over: Record<string, unknown> = {}): Record<string, unknown> {
  const { workspace, email, role, by } = makeOpenInvitation();
  return {
    workspace: { name: workspace },
    name: 'Omar Reed',
    email,
    role,
    by,
    expires: '2026-12-10T09:00:00.000Z',
    ...over,
  };
}

void test('AC1: inviting posts the name, address and role, and answers the member with the link and its last day', async () => {
  const s = fakeServer(201, { member: makeInvitedMember(), person: null, link: LINK, expires: '2026-12-10T09:00:00Z' });
  const omar = { name: 'Omar Reed', email: makeEmail('omar'), role: 'member' } as const;
  const invited = await httpInvitations(s.fetchFn).invite(omar);
  assert.deepEqual(s.calls, [`POST /api/invitations ${JSON.stringify(omar)}`]);
  assert.deepEqual(invited, { member: makeInvitedMember(), link: LINK, until: '2026-12-10' });
});

void test('AC2: a link is read by its token sent in the body, and the one kept by none', async () => {
  const s = fakeServer(200, makeRead());
  const invitations = httpInvitations(s.fetchFn);
  const read = [await invitations.read('token-1'), await invitations.read(null)];
  assert.deepEqual(s.calls, ['POST /api/invitations/read {"token":"token-1"}', 'POST /api/invitations/read {}']);
  assert.deepEqual(read, [makeOpenInvitation(), makeOpenInvitation()]);
});

void test('AC3: joining sends nothing but the request', async () => {
  const s = fakeServer(200, { workspace: { id: 'acme-1', name: 'Acme' } });
  await httpInvitations(s.fetchFn).accept();
  assert.deepEqual(s.calls, ['POST /api/invitations/accept {}']);
});

/** The error a join answered so rejects with. */
function refusalOf(status: number, body: unknown): Promise<unknown> {
  return httpInvitations(fakeServer(status, body).fetchFn)
    .accept()
    .then(
      () => null,
      (error: unknown) => error,
    );
}

/** Each refusal of the server's, and whether the link is over with it. */
const REFUSALS: readonly (readonly [number, boolean])[] = [
  [400, false],
  [401, false],
  [403, false],
  [404, true],
  [410, true],
  [422, false],
];

for (const [status, isOver] of REFUSALS) {
  void test(`AC5: ${String(status)} with its reason is a refusal, after which the link is ${isOver ? 'over' : 'still good'}`, async () => {
    const refusal = await refusalOf(status, { error: 'Not this one', reason: 'any' });
    assert.ok(refusal instanceof InvitationRefusedError);
    assert.deepEqual([String(refusal), refusal.isOver], ['InvitationRefusedError: Not this one', isOver]);
  });
}

void test('a failure of the server, and a refusal that gives no reason, are no refusals', async () => {
  const failures = [await refusalOf(500, { error: 'Something went wrong' }), await refusalOf(410, {})];
  assert.deepEqual(
    failures.map((one) => [one instanceof InvitationRefusedError, String(one)]),
    [
      [false, 'Error: HTTP 500'],
      [false, 'Error: HTTP 410'],
    ],
  );
});

void test('an answer that is no success opens nothing, whatever it carries', async () => {
  const read = await outcomesOf([300, 500], (status) =>
    httpInvitations(fakeServer(status, makeRead()).fetchFn).read('token-1'),
  );
  assert.deepEqual(read, ['HTTP 300', 'HTTP 500']);
});

void test('an answer the page cannot read is refused whole', async () => {
  const broken = [
    makeRead({ workspace: 'Acme' }),
    makeRead({ workspace: { name: 7 } }),
    makeRead({ email: null }),
    makeRead({ role: 'admin' }),
    makeRead({ by: 7 }),
    'nothing',
  ];
  const read = await outcomesOf(broken, (body) => httpInvitations(fakeServer(200, body).fetchFn).read('token-1'));
  assert.deepEqual(read, Array<string>(6).fill('HTTP 200'));
  const omar = { name: 'Omar Reed', email: makeEmail('omar'), role: 'member' } as const;
  const expires = '2026-12-10T09:00:00Z';
  const [member, link] = [makeInvitedMember(), LINK];
  const sent = [
    { member, expires },
    { member: 'Omar', link, expires },
    { member, link },
  ];
  const invited = await outcomesOf(sent, (body) => httpInvitations(fakeServer(201, body).fetchFn).invite(omar));
  assert.deepEqual(invited, ['HTTP 201', 'HTTP 201', 'HTTP 201']);
});
