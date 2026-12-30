// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the person who entered is among the tracker's people, over HTTP: offered after entering, kept, named in the
 * session after, its refusals, and nothing for a person signed in another way.
 *
 * @remarks
 * Called without a socket, as the router answers. The copy's workspace is in memory (`test/copying.ts`): it pulls
 * Trackly, whose people are Dana (dev-1, with her email) and Pat (pm-1, with none). Dana's live session is
 * `access-5` on the copy with sign-in.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { TrackerMatchService } from '../../src/application/trackerMatch.ts';
import type { CopyWorkspace } from '../../src/application/workspace.ts';
import { makeApp } from '../../src/interface/http.ts';
import type { Services } from '../../src/interface/services.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { folder, KeptReports, services, signedInCopy } from '../serving.ts';
import { cookieHeader, cookiesSet, makePersonNamed } from '../signingIn.ts';
import { makeEntry } from '../naming.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';

/** A request: its method, path, JSON body (none: no body) and the Cookie header sent. */
interface Sent {
  readonly method?: 'GET' | 'POST' | 'PUT';
  readonly path: string;
  readonly body?: unknown;
  readonly cookie?: string;
}

/** The answer's status, its JSON, and the Cookie header the browser sends after it. */
type Read = readonly [number, unknown, string];

/** The tracker's people as the offer lists them. */
const PEOPLE = [
  { id: 'dev-1', name: 'Dana' },
  { id: 'pm-1', name: 'Pat' },
];

/** The app over the fixtures' services with these changed, on the copy's own machine: how it answers a request. */
async function appOver(over: Partial<Services> = {}): Promise<(sent: Sent) => Promise<Read>> {
  const root = folder();
  const app = makeApp({ ...(await services(root, new KeptReports())), ...over }, { static: root, hosts: new Set() });
  return async ({ method = 'GET', path, body, cookie = '' }) => {
    const text = body === undefined ? null : JSON.stringify(body);
    const length = String(text?.length ?? 0);
    const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', 'Content-Length': length, Cookie: cookie };
    const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { method, body: text, headers }));
    const read = await answer.text();
    const set = cookieHeader(cookiesSet(answer.headers.getSetCookie().join(', ')));
    return [answer.status, read === '' ? null : JSON.parse(read), set];
  };
}

/** The services that follow this copy: its workspace, its team, entering by name and the match. */
function makeCopyServices(copy: CopyWorkspace): Pick<Services, 'workspace' | 'team' | 'entry' | 'match'> {
  const team = new TeamAccess(copy, new MemoryMembers());
  return { workspace: copy, team, entry: makeEntry(copy), match: new TrackerMatchService(copy) };
}

/** The app over a copy with sign-in, where Dana's session `access-5` is live. */
async function withSignIn(): Promise<(sent: Sent) => Promise<Read>> {
  const { copy, signIn, team } = await signedInCopy();
  return appOver({ signIn, ...makeCopyServices(copy), team });
}

test('nobody entered is told to enter first, and one entered by name is offered the tracker people', async () => {
  const send = await appOver();
  const before = await send({ path: '/api/match' });
  const [, , cookie] = await send({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  assert.deepEqual(
    [before, await send({ path: '/api/match', cookie })],
    [
      [401, { error: 'Enter first' }, ''],
      [200, { match: { tracker: 'Trackly', people: PEOPLE, current: null, asks: true } }, ''],
    ],
  );
});

test('a match kept is answered, and the session names the person entered as that tracker person after', async () => {
  const send = await appOver();
  const [, , cookie] = await send({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const kept = await send({ method: 'PUT', path: '/api/match', body: { person: 'pm-1' }, cookie });
  const [, session] = await send({ path: '/api/session', cookie });
  assert.deepEqual(
    [kept, session],
    [
      [200, { match: { tracker: 'Trackly', people: PEOPLE, current: 'pm-1', asks: false } }, ''],
      {
        person: { ...makePersonNamed({ name: 'Ola', member: 'pm-1' }), email: null },
        ways: ['name'],
        empty: false,
        names: ['Ola'],
      },
    ],
  );
});

test('a match kept from the page is written to the history as the person entered, with no comment', async () => {
  const { copy, store } = await openKeptCopy();
  const send = await appOver(makeCopyServices(copy));
  const [, , cookie] = await send({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  await send({ method: 'PUT', path: '/api/match', body: { person: 'pm-1' }, cookie });
  assert.deepEqual(store.log.at(-1), {
    by: nameEmail('Ola'),
    comment: '',
    summary: 'Matched to Pat in Trackly',
  });
});

test('a malformed match is 400, someone the tracker does not bring 422, and nobody entered 401', async () => {
  const send = await appOver();
  const [, , cookie] = await send({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  const answers = await Promise.all([
    send({ method: 'PUT', path: '/api/match', body: { person: 5 }, cookie }),
    send({ method: 'PUT', path: '/api/match', body: { person: 'dev-9' }, cookie }),
    send({ method: 'PUT', path: '/api/match', body: { person: 'pm-1' } }),
  ]);
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 422, 401],
  );
});

test('a person signed in another way is matched by the team, not here', async () => {
  const send = await withSignIn();
  const cookie = 'vikha_access=access-5';
  const answers = await Promise.all([
    send({ path: '/api/match', cookie }),
    send({ method: 'PUT', path: '/api/match', body: { person: 'pm-1' }, cookie }),
  ]);
  const refused = { error: 'Who you are in the tracker is said by the person who entered this copy by name' };
  assert.deepEqual(answers, [
    [403, refused, ''],
    [403, refused, ''],
  ]);
});

test('on a copy with sign-in, the person entered by name is offered the tracker people too', async () => {
  const send = await withSignIn();
  const [, , cookie] = await send({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  assert.deepEqual(await send({ path: '/api/match', cookie }), [
    200,
    { match: { tracker: 'Trackly', people: PEOPLE, current: null, asks: true } },
    '',
  ]);
});

/** Money received on the fixtures' first payment, its change naming `by` as its author. */
function makeReceiptBy(by: string): unknown {
  const received = [
    { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' },
    { date: '2026-12-03', amount: 150, rate: 1.15, rateSource: 'manual' },
  ];
  return {
    payment: { received },
    seen: 0,
    change: { action: 'receipt.add', by, comment: 'bank', summary: 'Received' },
  };
}

/** Who the history names as the author of the change the answer kept. */
function authorIn(answer: Read): unknown {
  const kept = z.object({ payment: z.object({ log: z.array(z.object({ by: z.string() })) }) }).safeParse(answer[1]);
  return kept.success ? kept.data.payment.log.at(-1)?.by : answer;
}

test('a change is recorded by the tracker person the owner matched, whoever the page names as its author', async () => {
  const send = await appOver(makeCopyServices((await openKeptCopy()).copy));
  const [, , cookie] = await send({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  await send({ method: 'PUT', path: '/api/match', body: { person: 'pm-1' }, cookie });
  const saved = await send({ method: 'POST', path: '/api/payments/PL-1', body: makeReceiptBy('dev-1'), cookie });
  assert.equal(authorIn(saved), 'pm-1');
});

test('a signed-in member records a change as themselves, never as the colleague the page names', async () => {
  const send = await withSignIn();
  const cookie = 'vikha_access=access-5';
  const saved = await send({ method: 'POST', path: '/api/payments/PL-1', body: makeReceiptBy('pm-1'), cookie });
  assert.equal(authorIn(saved), 'dev-1');
});
