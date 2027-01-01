// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The check of a tracker's connection over HTTP (#410): whose account a key opens and the projects it may see, for one
 * who may change the workspace's settings, over a fake Jira; nothing is kept, and the key is told nowhere.
 */
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { workspaceMember, type MemberRights } from '@vikha/domain';
import { test, vi } from 'vitest';
import { TrackerCheck } from '../../src/application/trackerCheck.ts';
import type { Fixed } from '../../src/domain/settingsRunning.ts';
import { JiraAccounts } from '../../src/infrastructure/atlassian/accounts.ts';
import { trackerAccounts } from '../../src/infrastructure/atlassian/sources.ts';
import { PrivateAddressError, publicOnly, type Resolve } from '../../src/infrastructure/publicAddress.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { answer } from '../http.ts';
import { FakeJira } from '../jiraSite.ts';
import { logged } from '../logging.ts';
import { makeSignedInApp, sendingAsDana, type Send } from '../signedIn.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** The route of the check. */
const ROUTE = '/api/workspace/tracker';

/** The refusal of a kept key asked at another address or account. */
const MOVED = 'A new tracker address or account takes its token typed again; the token set goes to no other place';

/** What the page asks: Acme's site and account as kept, and no key typed. */
function makeAsked(over: Readonly<Record<string, unknown>> = {}): string {
  return JSON.stringify({ site: 'https://acme.example', email: makeEmail('pm'), token: null, ...over });
}

/** Send as Dana, the owner unless `member` says what else she is, of a tracker that answers `send`. */
async function asking(
  send: FakeJira['send'],
  { member, fixed = {} }: { member?: Pick<MemberRights, 'role' | 'access'>; fixed?: Fixed } = {},
): Promise<Send> {
  const members = new MemoryMembers();
  const row = workspaceMember({ email: makeEmail(), person: 'dev-1', ...(member ?? { role: 'member' as const }) });
  if (member !== undefined) await members.keep('workspace-1', { member: row, by: makeEmail('nadia'), note: '' });
  const { copy } = await openKeptCopy({}, fixed);
  const tracker = new TrackerCheck(copy, new JiraAccounts(send));
  const owner = makeEmail(member === undefined ? 'dana' : 'nadia');
  return sendingAsDana(await makeSignedInApp(owner, members, { swapped: { tracker } }));
}

/** The key the last request to the tracker carried, as its account signs in. */
function keySent(jira: FakeJira): string {
  const basic = jira.asked.at(-1)?.headers?.['Authorization'] ?? '';
  return Buffer.from(basic.replace('Basic ', ''), 'base64').toString();
}

test('#410 AC1: the check names the account and every project it may see, by name, over the key kept', async () => {
  const jira = new FakeJira();
  jira.pageSize = 1;
  jira.projects = [{ id: '10003', key: 'AAA', name: 'Zoo' }, ...jira.projects];
  const answered = await (await asking(jira.send))(ROUTE, 'POST', makeAsked({ site: 'https://acme.example/' }));
  const projects = [
    { key: 'ACME', name: 'Acme Website' },
    { key: 'LUM', name: 'Lumen App' },
    { key: 'AAA', name: 'Zoo' },
  ];
  assert.deepEqual([answered, keySent(jira)], [[200, { who: 'Pat Lee', projects }], `${makeEmail('pm')}:token-1`]);
});

test('a key typed is the one tried, at another address and account too', async () => {
  const jira = new FakeJira();
  const send = await asking(jira.send);
  const lumen = { site: 'https://lumen.example', email: makeEmail('omar'), token: 'typed-1' };
  const [status] = await send(ROUTE, 'POST', makeAsked(lumen));
  assert.deepEqual(
    [status, keySent(jira), new URL(jira.asked[0]?.url ?? '').origin],
    [200, `${makeEmail('omar')}:typed-1`, 'https://lumen.example'],
  );
});

test.each([
  ['site', 'https://lumen.example'],
  ['email', makeEmail('omar')],
])('the key kept is never tried with another %s: it is typed again', async (part, value) => {
  const jira = new FakeJira();
  const answered = await (await asking(jira.send))(ROUTE, 'POST', makeAsked({ [part]: value }));
  assert.deepEqual([answered, jira.asked], [[422, { error: MOVED }], []]);
});

test('a key the environment sets is tried where the environment sends it, and nowhere else', async () => {
  const jira = new FakeJira();
  const send = await asking(jira.send, { fixed: { site: 'https://lumen.example', token: 'token-9' } });
  const [status] = await send(ROUTE, 'POST', makeAsked({ site: 'https://lumen.example' }));
  const sent = [keySent(jira), jira.asked.length];
  const elsewhere = await send(ROUTE, 'POST', makeAsked());
  const typed = await send(ROUTE, 'POST', makeAsked({ site: 'https://lumen.example', token: 'typed-1' }));
  const other = await send(ROUTE, 'POST', makeAsked({ site: 'https://lumen.example', email: makeEmail('omar') }));
  const set = "The copy's environment sets these settings; change them there: ";
  assert.deepEqual([status, sent, jira.asked.length], [200, [`${makeEmail('pm')}:token-9`, 2], 2]);
  assert.deepEqual(
    [elsewhere, typed, other],
    [
      [422, { error: `${set}site` }],
      [422, { error: `${set}token` }],
      [422, { error: MOVED }],
    ],
  );
});

test.each<[string, Readonly<Record<string, unknown>>, Fixed?]>([
  ['the address', { site: '', token: 'typed-1' }],
  ['the account', { email: ' ', token: 'typed-1' }],
  ['a key, none kept either', {}, { token: '' }],
])('a check without %s is refused before anything is asked', async (_part, over, fixed = {}) => {
  const jira = new FakeJira();
  const answered = await (await asking(jira.send, { fixed }))(ROUTE, 'POST', makeAsked(over));
  const error = "The tracker's address, account and token are all needed to check it";
  assert.deepEqual([answered, jira.asked], [[422, { error }], []]);
});

test.each([
  ['an address that is not https', makeAsked({ site: 'http://acme.example' })],
  ['an address with a login in it', makeAsked({ site: 'https://a:b@acme.example' })],
  ['an empty key', makeAsked({ token: ' ' })],
  ['a word it does not know', makeAsked({ project: 'ACME' })],
  ['no JSON', 'site'],
])('a check with %s is malformed', async (_said, text) => {
  const jira = new FakeJira();
  const [status] = await (await asking(jira.send))(ROUTE, 'POST', text);
  assert.deepEqual([status, jira.asked], [400, []]);
});

test('an address typed without https is told how to write it; a body over 8 KB is not read', async () => {
  const send = await asking(new FakeJira().send);
  const [[, short], long] = [
    await send(ROUTE, 'POST', makeAsked({ site: 'acme.example' })),
    await send(ROUTE, 'POST', makeAsked({ email: 'a'.repeat(9000) })),
  ];
  assert.deepEqual(short, { error: 'The address is written in full, as https://your-team.example' });
  assert.deepEqual(long, [400, { error: 'a JSON body of at most 8 KB is expected' }]);
});

test('a wrong key is refused in plain words, once, the key in no answer and no line of the log', async () => {
  const jira = new FakeJira();
  jira.refusing = 401;
  const send = await asking(jira.send);
  const [answered, lines] = await logged(() => send(ROUTE, 'POST', makeAsked({ token: 'typed-1' })));
  assert.deepEqual(answered, [422, { error: 'The tracker does not know this account or its token' }]);
  assert.deepEqual([JSON.stringify([answered, lines]).includes('typed-1'), jira.asked.length], [false, 1]);
});

test.each([
  [403, 'The tracker does not let this account in'],
  [404, 'No tracker was found at this address'],
  [429, 'The tracker asks to wait: too many requests. Try again in a minute'],
  [503, 'The tracker did not answer. Try again'],
  [418, 'The tracker could not be checked'],
])('a tracker that answers %i is told in plain words, asked once', async (status, error) => {
  const jira = new FakeJira();
  jira.refusing = status;
  const answered = await (await asking(jira.send))(ROUTE, 'POST', makeAsked());
  assert.deepEqual([answered, jira.asked.length], [[422, { error }], 1]);
});

/** A sender of nothing. */
const unasked: FakeJira['send'] = () => Promise.reject(new Error('unused'));

/** A look-up of a name that fails with this code, as Node's own does. */
function unresolved(code: string): Resolve {
  const failure = Object.assign(new Error(`getaddrinfo ${code} acme.example`), { code, syscall: 'getaddrinfo' });
  return () => Promise.reject(failure);
}

test('an address that is not public, one nobody answers at, one that does not exist and one that is no tracker are told in plain words', async () => {
  const failing =
    (error: Error): FakeJira['send'] =>
    () =>
      Promise.reject(error);
  const sends: FakeJira['send'][] = [
    failing(new PrivateAddressError('10.0.0.1 is not public')),
    failing(new TypeError('fetch failed', { cause: new Error('ECONNREFUSED') })),
    publicOnly(unasked, unresolved('ENOTFOUND')),
    publicOnly(unasked, unresolved('EAI_AGAIN')),
    () => Promise.resolve(answer('<p>Acme</p>')),
  ];
  const answers = await Promise.all(sends.map(async (send) => (await asking(send))(ROUTE, 'POST', makeAsked())));
  assert.deepEqual(answers, [
    [422, { error: 'No tracker was found at this address' }],
    [422, { error: 'The tracker did not answer. Try again' }],
    [422, { error: 'No tracker was found at this address' }],
    [422, { error: 'The tracker did not answer. Try again' }],
    [422, { error: 'What answers at this address is not a tracker Vikha can read' }],
  ]);
});

test('an account that may see no project is named with none; one without a name goes by its email', async () => {
  const jira = new FakeJira();
  jira.projects = [];
  const nameless: FakeJira['send'] = (request) =>
    request.url.endsWith('/myself') ? Promise.resolve(answer({ accountId: 'pm-1' })) : jira.send(request);
  assert.deepEqual(await (await asking(nameless))(ROUTE, 'POST', makeAsked()), [
    200,
    { who: makeEmail('pm'), projects: [] },
  ]);
});

test('one who may not change the settings, or sees only some projects, checks nothing', async () => {
  const jira = new FakeJira();
  const viewing = await asking(jira.send, { member: { role: 'manager', access: {} } });
  const some = { areas: { settings: 'edit' }, projects: ['acmewebsite'] } as const;
  const limited = await asking(jira.send, { member: { role: 'manager', access: some } });
  assert.deepEqual(
    [await viewing(ROUTE, 'POST', makeAsked()), await limited(ROUTE, 'POST', makeAsked()), jira.asked],
    [
      [403, { error: 'You may not edit the settings of this workspace' }],
      [403, { error: "Only a person who sees every project checks the tracker's connection" }],
      [],
    ],
  );
});

test('a copy that holds no workspace checks nothing', async () => {
  const { copy } = await openKeptCopy();
  await copy.remove({ by: 'copy key', name: 'Acme' });
  const jira = new FakeJira();
  const check = new TrackerCheck(copy, new JiraAccounts(jira.send));
  const asked = { site: 'https://acme.example', email: makeEmail('pm'), token: 'typed-1' };
  const refused = { name: 'RefusedError', message: 'This copy holds no workspace' };
  const again = () => Promise.resolve({ rights: OWNERS_RIGHTS, email: null });
  await assert.rejects(check.check(OWNERS_RIGHTS, asked, again), refused);
  assert.deepEqual(jira.asked, []);
});

test('on a copy without sign-in one who entered by no name is told to enter first, and nothing is asked', async () => {
  const jira = new FakeJira();
  const { copy } = await openKeptCopy();
  const tracker = new TrackerCheck(copy, new JiraAccounts(jira.send));
  const app = await makeSignedInApp(makeEmail('dana'), undefined, { swapped: { tracker, signIn: null } });
  assert.deepEqual(
    [await sendingAsDana(app)(ROUTE, 'POST', makeAsked()), jira.asked],
    [[401, { error: 'Enter first' }], []],
  );
});

test('a refusal carries what the tracker answered, for the log', async () => {
  const jira = new FakeJira();
  jira.refusing = 401;
  await assert.rejects(new JiraAccounts(jira.send).seenBy(makeSignIn()), (error: Error) => {
    assert.deepEqual(
      [error.name, error.cause instanceof Error && error.cause.name],
      ['RefusedError', 'HttpStatusError'],
    );
    return true;
  });
});

/** Acme's account with a key typed, at this address. */
function makeSignIn(site = 'https://acme.example'): { site: string; email: string; token: string } {
  return { site, email: makeEmail('pm'), token: 'typed-1' };
}

test('the check of a copy asks no address inside its own network, refused before anything is sent', async () => {
  await assert.rejects(trackerAccounts().seenBy(makeSignIn('https://127.0.0.1')), (error: Error) => {
    assert.ok(error.cause instanceof PrivateAddressError);
    return true;
  });
});

test('a check ends at its deadline, as of a site that does not answer, and asks nothing after it', async () => {
  const jira = new FakeJira();
  const late = Promise.withResolvers<undefined>();
  const slow: FakeJira['send'] = async (request) => {
    await late.promise;
    return jira.send(request);
  };
  await assert.rejects(new JiraAccounts(slow, 20).seenBy(makeSignIn()), {
    name: 'RefusedError',
    message: 'The tracker did not answer. Try again',
    cause: Object.assign(new Error('The check took too long'), { name: 'TimeoutError' }),
  });
  late.resolve(undefined);
  await setImmediate();
  assert.equal(jira.asked.length, 1);
});

test('a check may take a minute in all', async () => {
  const deadline = vi.spyOn(AbortSignal, 'timeout');
  await new JiraAccounts(new FakeJira().send).seenBy(makeSignIn());
  assert.deepEqual(deadline.mock.calls, [[60_000]]);
  deadline.mockRestore();
});

test('a check reads at most fifty pages of projects', async () => {
  const jira = new FakeJira();
  jira.pageSize = 1;
  jira.projects = Array.from({ length: 51 }, (_one, at) => ({ id: String(at), key: `P${String(at)}`, name: 'P' }));
  await assert.rejects(new JiraAccounts(jira.send).seenBy(makeSignIn()), {
    message: 'The tracker did not answer. Try again',
  });
});
