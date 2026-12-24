// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Rights over HTTP: the server sends a person only what they may see and refuses what they may not change.
 *
 * @remarks
 * Called without a socket, as the router answers; the sign-in server is in memory (`test/signingIn.ts`), where
 * `access-1` is Dana's live token. Dana is on the workspace's team; Nadia owns it unless a test makes Dana the owner.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, workspaceMember } from '@vikha/domain';
import { Hono } from 'hono';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { Bound, Ctx } from '../../src/interface/answering.ts';
import { makeApp } from '../../src/interface/http.ts';
import { accessIn, roleOfAsker } from '../../src/interface/rights.ts';
import { CountingSecrets } from '../access.ts';
import { MemoryMembers, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { asDana } from '../signedIn.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';

/** Which of the plan's money parts an answer carries. */
function moneyIn([, body]: readonly [number, unknown]): string[] {
  const plan = typeof body === 'object' && body !== null && 'plan' in body ? body.plan : null;
  const parts = ['payments', 'finance', 'paymentsAsOf', 'unplaced', 'costs'];
  return typeof plan === 'object' && plan !== null ? parts.filter((part) => part in plan) : ['no plan'];
}

test('the owner gets the plan with its money; a member gets it without any', async () => {
  const [owner, member] = [await asDana(makeEmail()), await asDana(makeEmail('nadia'))];
  assert.deepEqual(
    [moneyIn(await owner('/api/plan')), moneyIn(await member('/api/plan'))],
    [['payments', 'finance', 'paymentsAsOf', 'unplaced', 'costs'], []],
  );
});

test('a member may not change money or settings or read the rates: 403 says which area', async () => {
  const send = await asDana(makeEmail('nadia'));
  assert.deepEqual(
    [await send('/api/costs', 'POST', '{}'), await send('/api/settings', 'PUT', '{}'), await send('/api/rates')],
    [
      [403, { error: 'You may not edit the money of this workspace' }],
      [403, { error: 'You may not edit the settings of this workspace' }],
      [403, { error: 'You may not view the money of this workspace' }],
    ],
  );
});

test('finance set by the owner reads the rates; one who left the workspace gets nothing at all', async () => {
  const finance = new MemoryMembers();
  await finance.keep('workspace-1', {
    member: workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'finance' }),
    by: makeEmail('nadia'),
    note: '',
  });
  const left = new MemoryMembers();
  await left.keep('workspace-1', {
    member: workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', state: 'left' }),
    by: makeEmail('nadia'),
    note: '',
  });
  const [asFinance, asLeft] = [await asDana(makeEmail('nadia'), finance), await asDana(makeEmail('nadia'), left)];
  assert.deepEqual(
    [(await asFinance('/api/rates?date=2026-12-01&currency=EUR'))[0], await asLeft('/api/plan')],
    [200, [403, { error: 'You are not in this workspace' }]],
  );
});

/** Omar, off the team, invited in this role (finance by default), as the page sends him. */
function makeOmarSave(role = 'finance'): string {
  const member = { email: makeEmail('omar'), person: null, role, access: {}, state: 'invited' };
  return JSON.stringify({ member, note: 'books the invoices' });
}

test('the owner lists the team and sets Omar’s access: the list after it has him invited as finance', async () => {
  const send = await asDana(makeEmail());
  const before = await send('/api/members');
  const after = await send('/api/members', 'PUT', makeOmarSave());
  assert.deepEqual(
    [before, after],
    [
      [200, { members: [{ email: makeEmail(), person: 'dev-1', role: 'owner', access: {}, state: 'active' }] }],
      [
        200,
        {
          members: [
            { email: makeEmail(), person: 'dev-1', role: 'owner', access: {}, state: 'active' },
            { email: makeEmail('omar'), person: null, role: 'finance', access: {}, state: 'invited' },
          ],
        },
      ],
    ],
  );
});

test('a member may not change anyone’s access, and a malformed or owner-making change is refused', async () => {
  const [member, owner] = [await asDana(makeEmail('nadia')), await asDana(makeEmail())];
  assert.deepEqual(
    [
      await member('/api/members', 'PUT', makeOmarSave()),
      (await owner('/api/members', 'PUT', '{"member": {}}'))[0],
      await owner('/api/members', 'PUT', makeOmarSave('owner')),
    ],
    [
      [403, { error: 'You may not edit the people of this workspace' }],
      400,
      [403, { error: 'The workspace has one owner; nobody is made the owner here' }],
    ],
  );
});

/** The app over the test services, where nobody signs in. */
async function withoutSignIn(): Promise<(path: string) => Promise<readonly [number, unknown]>> {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  return async (path) => {
    const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { headers: { Host: '127.0.0.1' } }));
    return [answer.status, await answer.json()];
  };
}

test('a copy where nobody signs in has no «Team and access» and serves the plan whole, as its owner sees it', async () => {
  const send = await withoutSignIn();
  const [members, plan] = [await send('/api/members'), await send('/api/plan')];
  assert.deepEqual(
    [members, plan[0], moneyIn(plan)],
    [[404, { error: 'Not Found' }], 200, ['payments', 'finance', 'paymentsAsOf', 'unplaced', 'costs']],
  );
});

test('a route that reads the access without the rights guard before it refuses to answer, rather than answer all', async () => {
  const app = new Hono<Bound>();
  const signed = {
    ...(await services(folder(), new KeptReports())),
    signIn: new SignInService(new MemoryIdentities(), new CountingSecrets(), (await openKeptCopy()).door),
  };
  app.get('/open', (c) => c.json(accessIn(c, signed)));
  app.onError((error: Error, c: Ctx) => c.text(error.message, 500));
  const answer = await app.fetch(new Request('http://127.0.0.1/open'));
  assert.deepEqual([answer.status, await answer.text()], [500, '/open is not behind the rights guard']);
});

test('a route that reads the role without the rights guard before it refuses to answer too, naming the guard', async () => {
  const app = new Hono<Bound>();
  const signIn = new SignInService(new MemoryIdentities(), new CountingSecrets(), (await openKeptCopy()).door);
  const signed = { ...(await services(folder(), new KeptReports())), signIn };
  app.get('/role', (c) => c.json(roleOfAsker(c, signed)));
  app.onError((error: Error, c: Ctx) => c.text(error.message, 500));
  const answer = await app.fetch(new Request('http://127.0.0.1/role'));
  assert.deepEqual([answer.status, await answer.text()], [500, '/role is not behind the rights guard']);
});

test('#379: a person entered by name on a copy where nobody signs in has their own access, never the owner’s', async () => {
  const app = new Hono<Bound>();
  const unsigned = await services(folder(), new KeptReports());
  app.use(async (c, next) => {
    c.set('signedIn', makeSignedIn());
    c.set('access', ROLE_TEMPLATES.member);
    await next();
  });
  app.get('/open', (c) => c.json(accessIn(c, unsigned)));
  const answer = await app.fetch(new Request('http://127.0.0.1/open'));
  assert.deepEqual(await answer.json(), ROLE_TEMPLATES.member);
});
