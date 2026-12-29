// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An invitation over HTTP, from the owner's «invite» to its person in the workspace: the link made, read, joined with
 * by signing in or by somebody signed in already, and refused with a reason to anyone else.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeApp } from '../../src/interface/http.ts';
import { CountingSecrets } from '../access.ts';
import { makeEmail } from '../factories.ts';
import { makeInvitee, makeInviting } from '../inviting.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { makeOmar } from '../waiting.ts';

/** An answer: its status, its body (null when it is no JSON), where it sends the browser. */
interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly location: string | null;
}

/** A browser on the copy's own machine that keeps its cookies. */
class Browser {
  readonly jar = new Map<string, string>();
  readonly #app: ReturnType<typeof makeApp>;

  /** On this app, with these cookies. */
  constructor(app: ReturnType<typeof makeApp>, cookies: Readonly<Record<string, string>> = {}) {
    this.#app = app;
    for (const [name, value] of Object.entries(cookies)) this.jar.set(name, value);
  }

  /** Open an address. */
  open(path: string): Promise<Answer> {
    return this.#sent(path, { method: 'GET' });
  }

  /** Post this JSON; nothing when there is none. */
  post(path: string, value?: unknown): Promise<Answer> {
    if (value === undefined) return this.#sent(path, { method: 'POST' });
    const body = JSON.stringify(value);
    const headers = { 'Content-Type': 'application/json', 'Content-Length': String(body.length) };
    return this.#sent(path, { method: 'POST', body, headers });
  }

  /** Sign in with Google from the invitation's page: where it ends. */
  async signIn(): Promise<string | null> {
    await this.open('/auth/start/google?page=/invite');
    return (await this.open('/auth/back?code=code-1&state=secret-2')).location;
  }

  /** The answer to the request with the cookies kept, those it sets kept. */
  async #sent(path: string, init: RequestInit): Promise<Answer> {
    const headers = new Headers(init.headers);
    headers.set('Host', '127.0.0.1');
    headers.set('Cookie', [...this.jar].map(([name, value]) => `${name}=${value}`).join('; '));
    const answer = await this.#app.fetch(new Request(`http://127.0.0.1${path}`, { ...init, headers }));
    for (const line of answer.headers.getSetCookie()) this.#keep(line);
    const isJson = (answer.headers.get('Content-Type') ?? '').startsWith('application/json');
    const body: unknown = isJson ? await answer.json() : null;
    return { status: answer.status, body, location: answer.headers.get('Location') };
  }

  /** Keep the cookie the line sets, or drop it. */
  #keep(line: string): void {
    const [pair = ''] = line.split(';');
    const at = pair.indexOf('=');
    if (line.includes('Max-Age=0')) this.jar.delete(pair.slice(0, at));
    else this.jar.set(pair.slice(0, at), pair.slice(at + 1));
  }
}

/** Dana's copy, her browser, one of whoever signs in with `code-1` (Omar), and what is behind them. */
async function makeInvitingApp(account = makeOmar()): Promise<
  Awaited<ReturnType<typeof makeInviting>> & {
    readonly identities: MemoryIdentities;
    readonly dana: Browser;
    readonly omar: Browser;
    readonly fresh: () => Browser;
  }
> {
  const inviting = await makeInviting();
  const { memory, team, invitations } = inviting;
  const identities = new MemoryIdentities(account);
  identities.live.set('access-dana', makeSignedIn());
  const signIn = new SignInService(identities, new CountingSecrets(), memory.door);
  const root = folder();
  const base = await services(root, new KeptReports());
  const app = makeApp(
    { ...base, workspace: memory.copy, signIn, team, invitations },
    { static: root, hosts: new Set() },
  );
  const dana = new Browser(app, { vikha_access: 'access-dana' });
  return { ...inviting, identities, dana, omar: new Browser(app), fresh: () => new Browser(app) };
}

/** The page a refusal goes back to and all its address says: the sentence, the reason, the account another one mends. */
function toldAt(location: string | null): string[] {
  const at = new URL(location ?? '', 'http://127.0.0.1');
  return [at.pathname, ...at.searchParams.values()];
}

/** What a refused invitation answers. */
function makeRefusal(reason: string, error: string): unknown {
  return { error, reason };
}

/** What a used invitation answers. */
const USED = makeRefusal('used', 'This invitation was used already; sign in as usual, or ask for a new one');

test('AC1: the owner invites Omar and gets his link once; «Team and access» lists him as invited', async () => {
  const { dana } = await makeInvitingApp();
  const sent = await dana.post('/api/invitations', makeInvitee());
  const member = { ...{ email: makeEmail('omar'), person: null, role: 'member' }, access: {}, state: 'invited' };
  const given = { word: 'member', roles: [{ role: 'member', projects: 'all' }], except: [] };
  const [link, expires] = ['http://127.0.0.1/invite#secret-1', '2027-01-22T08:00:00.000Z'];
  assert.deepEqual([sent.status, sent.body], [201, { member: { ...member, ...given }, person: null, link, expires }]);
  assert.partialDeepStrictEqual((await dana.open('/api/members')).body, { members: [{ role: 'owner' }, member] });
});

test('Omar invited to one project is kept with that one, and a link sent again changes nothing of it', async () => {
  const { dana } = await makeInvitingApp();
  const kept = { role: 'finance', access: { projects: ['pier'] } } as const;
  await dana.post('/api/invitations', makeInvitee({ given: kept }));
  assert.equal((await dana.post('/api/invitations', makeInvitee({ given: null }))).status, 201);
  assert.partialDeepStrictEqual((await dana.open('/api/members')).body, { members: [{ role: 'owner' }, kept] });
});

test('AC2: the link shows nobody signed in what it opens, then the browser reads it again with no token', async () => {
  const { dana, omar } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  const read = await omar.post('/api/invitations/read', { token: 'secret-1' });
  const { name, email } = makeInvitee();
  const shown = { workspace: { name: 'Acme' }, name, email, role: 'member' };
  assert.deepEqual([read.status, read.body], [200, { ...shown, by: 'Dana', expires: '2027-01-22T08:00:00.000Z' }]);
  assert.deepEqual([omar.jar.get('vikha_invite'), await omar.post('/api/invitations/read', {})], ['secret-1', read]);
});

test('AC3, #393 AC1: Omar signs in from the link and is in Acme, asked first how he is seen, his invitation used up', async () => {
  const { dana, omar, memory } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  const ended = await omar.signIn();
  const session = await omar.open('/api/session');
  assert.deepEqual([ended, omar.jar.get('vikha_workspace')], ['/?new=person', memory.copy.held()?.id]);
  assert.deepEqual([omar.jar.has('vikha_invite'), omar.jar.has('vikha_verifier')], [false, false]);
  assert.partialDeepStrictEqual(session, { status: 200, body: { person: { email: makeEmail('omar') } } });
  assert.equal((await omar.open('/api/plan')).status, 200);
});

test('AC3: somebody signed in already joins without signing in again', async () => {
  const { dana, fresh, identities, memory } = await makeInvitingApp();
  identities.live.set('access-omar', makeOmar());
  memory.belonging.theirs.set(makeEmail('omar'), ['workspace-of-his']);
  await dana.post('/api/invitations', makeInvitee());
  const omar = fresh();
  omar.jar.set('vikha_access', 'access-omar');
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  const joined = await omar.post('/api/invitations/accept');
  assert.deepEqual([joined.status, joined.body], [200, { workspace: { id: 'workspace-1', name: 'Acme' } }]);
  assert.deepEqual([omar.jar.get('vikha_workspace'), omar.jar.has('vikha_invite')], ['workspace-1', false]);
});

test('AC4: the link opened again after Omar joined is refused as used, and kept no more', async () => {
  const { dana, omar, fresh } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  const second = fresh();
  for (const browser of [omar, second]) await browser.post('/api/invitations/read', { token: 'secret-1' });
  await omar.signIn();
  const again = await second.post('/api/invitations/read', {});
  assert.deepEqual([again.status, again.body, second.jar.has('vikha_invite')], [410, USED, false]);
});

test('AC4: of two browsers that sign in with one link, the later keeps no session and is told why', async () => {
  const { dana, omar, store, identities } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  store.meanwhile = async () => {
    await store.redeem('sha:secret-1', 1_800_000_000);
  };
  const ended = await omar.signIn();
  const told = ['/invite', 'This invitation was used already; sign in as usual, or ask for a new one', 'used'];
  assert.deepEqual([toldAt(ended), identities.ended, omar.jar.has('vikha_workspace')], [told, ['access-1'], false]);
});

test('AC5: an invitation that ran out is refused when it is read, and while its person signs in', async () => {
  const { dana, omar, moment, identities } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  moment.at += 604_800;
  const told = 'This invitation ran out; ask for a new one';
  assert.deepEqual([toldAt(await omar.signIn()), identities.answered], [['/invite', told, 'expired'], []]);
  const read = await omar.post('/api/invitations/read', {});
  assert.deepEqual([read.status, read.body], [410, makeRefusal('expired', told)]);
});

test('AC5: a link the copy does not know, and none at all, are refused', async () => {
  const { omar } = await makeInvitingApp();
  const told = makeRefusal('unknown', 'This invitation link is not one of this copy; ask for a new one');
  const [mangled, none] = [
    await omar.post('/api/invitations/read', { token: 'x;y' }),
    await omar.post('/api/invitations/read', {}),
  ];
  assert.deepEqual([mangled.status, mangled.body, none.status, none.body], [404, told, 404, told]);
  assert.deepEqual(toldAt(await omar.signIn()), ['/invite', 'Open the invitation link again, then sign in']);
});

test('AC6: another address gets no session and is told why, and the link still works for Omar', async () => {
  const { dana, omar, identities, invitations } = await makeInvitingApp(makeOmar({ email: makeEmail('lee') }));
  await dana.post('/api/invitations', makeInvitee());
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  const said = 'This invitation is for another address; sign in with the one it was sent to';
  const told = ['/invite', said, 'otherAddress', makeEmail('lee')];
  assert.deepEqual([toldAt(await omar.signIn()), identities.ended], [told, ['access-1']]);
  assert.deepEqual([omar.jar.get('vikha_invite'), (await invitations.open('secret-1')).role], ['secret-1', 'member']);
});

test('AC6: the invited address the provider does not vouch for gets no session', async () => {
  const { dana, omar, identities, team } = await makeInvitingApp(makeOmar({ emailVerified: false }));
  await dana.post('/api/invitations', makeInvitee());
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  const [page, , ...why] = toldAt(await omar.signIn());
  const state = (await team.memberOf(makeEmail('omar')))?.state;
  assert.deepEqual(
    [page, why, identities.ended, state],
    ['/invite', ['unproven', makeEmail('omar')], ['access-1'], 'invited'],
  );
});

test('AC6: somebody signed in with another address does not join, and keeps the invitation', async () => {
  const { dana } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  await dana.post('/api/invitations/read', { token: 'secret-1' });
  const refused = await dana.post('/api/invitations/accept');
  const told = 'This invitation is for another address; sign in with the one it was sent to';
  assert.deepEqual([refused.status, refused.body], [403, makeRefusal('otherAddress', told)]);
  assert.equal(dana.jar.get('vikha_invite'), 'secret-1');
});

test('AC6: a name typed proves no address: whoever entered by it does not join, whatever address it is kept by', async () => {
  const { omar, invitations } = await makeInvitingApp();
  await omar.post('/api/who', { name: 'Dana' });
  await invitations.invite(makeSignedIn(), makeInvitee({ email: nameEmail('Dana') }));
  await omar.post('/api/invitations/read', { token: 'secret-1' });
  const refused = await omar.post('/api/invitations/accept');
  assert.deepEqual([refused.status, (await invitations.open('secret-1')).role], [403, 'member']);
});

test('AC7: a member who may not edit the team invites nobody', async () => {
  const { dana, fresh, identities, store } = await makeInvitingApp();
  await dana.post('/api/invitations', makeInvitee());
  await store.redeem('sha:secret-1', 1_800_000_000);
  identities.live.set('access-omar', makeOmar());
  const omar = fresh();
  omar.jar.set('vikha_access', 'access-omar');
  const refused = await omar.post('/api/invitations', makeInvitee({ email: makeEmail('lee') }));
  assert.deepEqual([refused.status, refused.body], [403, { error: 'You may not edit the people of this workspace' }]);
  assert.equal(store.held.length, 1);
});

test('AC7: an invitation is asked for with a name, an address and a role to give: 400 without', async () => {
  const { dana, store } = await makeInvitingApp();
  const wrong = [
    makeInvitee({ name: ' ' }),
    makeInvitee({ email: 'omar' }),
    makeInvitee({ given: { role: 'owner', access: {} } }),
    {},
  ];
  const statuses: (number | string)[] = [];
  for (const body of wrong) statuses.push((await dana.post('/api/invitations', body)).status);
  assert.deepEqual([statuses, store.held], [[400, 400, 400, 400], []]);
});

test('AC7: the owner’s own address is not invited, and somebody in already neither', async () => {
  const { dana, store } = await makeInvitingApp();
  assert.equal((await dana.post('/api/invitations', makeInvitee({ email: makeEmail() }))).status, 403);
  await dana.post('/api/invitations', makeInvitee());
  await store.redeem('sha:secret-2', 1_800_000_000);
  const again = await dana.post('/api/invitations', makeInvitee());
  assert.deepEqual([again.status, again.body], [422, { error: 'This person is in the workspace already' }]);
});

test('AC7: accepting takes somebody signed in', async () => {
  const { omar } = await makeInvitingApp();
  assert.equal((await omar.post('/api/invitations/accept')).status, 401);
});

test('a copy where nobody signs in has no invitations', async () => {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  const browser = new Browser(app);
  const paths = ['/api/invitations', '/api/invitations/read', '/api/invitations/accept'];
  const statuses: (number | string)[] = [];
  for (const path of paths) statuses.push((await browser.post(path, makeInvitee())).status);
  assert.deepEqual(statuses, [404, 404, 404]);
});
