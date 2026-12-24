// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar over HTTP (#427): begun from the settings, answered by the account in the browser that
 * began it, offered to that person alone, and connected by the save of the settings; let go by another save.
 *
 * @remarks
 * Called without a socket, as the router answers; Dana (`access-1`) owns the workspace unless a test says. The calendar
 * service is in memory (`test/connecting.ts`).
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TeamCalendarAsked } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { openChangingCopy } from '../changingSignIn.ts';
import { MemoryAccounts } from '../connecting.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { folder, namedCopyApp } from '../serving.ts';
import { makeSignedInApp, sendingAsDana, type Send } from '../signedIn.ts';
import { cookieHeader } from '../signingIn.ts';
import { makeWorkspaceChange } from '../workspaces.ts';

stopTheClock();

/** Where connecting is begun and what it gave is read. */
const PATH = '/api/workspace/calendar';

/** The copy's own address, as the calendar service knows it. */
const HERE = 'http://127.0.0.1:63300';

/** The page that closes the window, as the build holds it in these tests. */
const PAGE = '<main id="calendar"></main>';

/** A copy owned by this person, Dana signed in, that connects calendars: its service, and how it is asked. */
async function connecting(owner = makeEmail()): Promise<{
  readonly accounts: MemoryAccounts;
  readonly memory: Awaited<ReturnType<typeof makeSignedInApp>>['memory'];
  readonly send: Send;
  readonly fetched: (path: string, init?: RequestInit) => Promise<Response>;
}> {
  const [accounts, root] = [new MemoryAccounts(), folder()];
  writeFileSync(join(root, 'calendarBack.html'), PAGE);
  const made = await makeSignedInApp(owner, undefined, { root });
  made.memory.connecting.accounts = () => accounts;
  const fetched = async (path: string, init: RequestInit = {}): Promise<Response> =>
    made.app.fetch(
      new Request(`${HERE}${path}`, {
        headers: { Host: '127.0.0.1:63300', Cookie: 'vikha_access=access-1' },
        ...init,
      }),
    );
  return { accounts, memory: made.memory, send: sendingAsDana(made), fetched };
}

/** What a copy of {@link connecting} is asked with. */
type Asking = Awaited<ReturnType<typeof connecting>>;

/** Dana's browser once she began: where it goes, the state it brings back and the cookies it keeps. */
async function begun({ fetched }: Asking): Promise<{ url: URL; state: string; cookie: string }> {
  const answer = await fetched(PATH, { method: 'POST' });
  const { url } = z.object({ url: z.string() }).parse(await answer.json());
  const went = new URL(url);
  const cookie = `vikha_access=access-1; ${cookieHeader(answer.headers.getSetCookie())}`;
  return { url: went, state: went.searchParams.get('state') ?? '', cookie };
}

/** The account's answer brought back by the browser with this cookie. */
function cameBack({ fetched }: Asking, cookie: string, query: Record<string, string>): Promise<Response> {
  const headers = { Host: '127.0.0.1:63300', Cookie: cookie };
  return fetched(`/auth/calendar?${new URLSearchParams(query).toString()}`, { headers });
}

/** Dana let her account in, from the click to the closing page. */
async function letIn(copy: Asking): Promise<void> {
  const { state, cookie } = await begun(copy);
  await cameBack(copy, cookie, { state, code: 'code-1' });
}

/** A save of the settings with this said of the team's calendar, the calendar's address as kept. */
function saveOf(teamCalendar: TeamCalendarAsked | 'off'): string {
  const change = makeWorkspaceChange({ calendar: 'time-off@acme.example', token: 'token-2', teamCalendar });
  return JSON.stringify({ workspace: change, why: { comment: '', summary: 'Team calendar' } });
}

/** The team's calendar of an answer; null when none is connected. */
function calendarOf([, body]: readonly [number, unknown]): Readonly<Record<string, unknown>> | null {
  const answered = z.object({ workspace: z.object({ teamCalendar: z.looseObject({}).nullable() }) });
  return answered.parse(body).workspace.teamCalendar;
}

test('AC1: a person lets an account in, is offered its calendars, and the one they save is connected', async () => {
  const copy = await connecting();
  const { url, state, cookie } = await begun(copy);
  assert.deepEqual(
    [url.host, copy.accounts.returns.backOf(state)],
    ['calendars.acme.example', `${HERE}/auth/calendar`],
  );
  const back = await cameBack(copy, cookie, { state, code: 'code-1' });
  assert.deepEqual([back.status, await back.text(), back.headers.get('X-Frame-Options')], [200, PAGE, 'DENY']);
  assert.deepEqual(
    copy.accounts.answered.map(([{ code }]) => code),
    ['code-1'],
  );
  const calendars = [
    { id: 'team-calendar', name: 'Team time off', right: 'write' },
    { id: 'holidays', name: 'Holidays', right: 'read' },
  ];
  const offered = calendars.map((calendar) => ({ ...calendar, events: 0 }));
  assert.deepEqual(await copy.send(PATH), [200, { account: makeEmail(), calendars: offered }]);
  const saved = await copy.send('/api/workspace', 'PUT', saveOf({ account: makeEmail(), id: 'holidays', again: true }));
  const known = { account: makeEmail(), id: 'holidays', calendars, why: null };
  const exchanged = { syncedAt: '', unwritten: 0 };
  assert.deepEqual([saved[0], { ...calendarOf(saved), syncedAt: '' }], [200, { ...known, ...exchanged }]);
  assert.equal(JSON.stringify(saved).includes('key-1'), false);
  assert.deepEqual(await copy.send(PATH), [404, { error: 'No calendar is being connected; start again' }]);
});

test('AC6: a connected calendar is let go with its key by a save, and what came from it stays', async () => {
  const copy = await connecting();
  await letIn(copy);
  await copy.send('/api/workspace', 'PUT', saveOf({ account: makeEmail(), id: 'team-calendar', again: true }));
  const kept = copy.memory.store.kept?.secrets.calendarKey;
  const off = await copy.send('/api/workspace', 'PUT', saveOf('off'));
  assert.deepEqual(
    [kept, off[0], calendarOf(off), copy.memory.store.kept?.secrets.calendarKey],
    ['key-1', 200, null, undefined],
  );
});

test('a save that says nothing of the team’s calendar leaves what an account gave, for the save that connects it', async () => {
  const copy = await connecting();
  await letIn(copy);
  const workspace = makeWorkspaceChange({ calendar: 'time-off@acme.example', token: 'token-2' });
  const other = JSON.stringify({ workspace, why: { comment: '', summary: 'Settings' } });
  const [between] = await copy.send('/api/workspace', 'PUT', other);
  const connected = saveOf({ account: makeEmail(), id: 'team-calendar', again: true });
  const saved = await copy.send('/api/workspace', 'PUT', connected);
  assert.deepEqual([between, saved[0], calendarOf(saved)?.['id']], [200, 200, 'team-calendar']);
});

test('an account that closed the door is told with its reason, and nothing can be saved from it', async () => {
  const copy = await connecting();
  const { state, cookie } = await begun(copy);
  await cameBack(copy, cookie, { state, error: 'access_denied', code: 'code-1' });
  assert.deepEqual(await copy.send(PATH), [422, { error: 'The account did not let Vikha in', why: 'cancelled' }]);
  const [status] = await copy.send(
    '/api/workspace',
    'PUT',
    saveOf({ account: makeEmail(), id: 'holidays', again: true }),
  );
  assert.deepEqual([status, copy.memory.store.kept?.settings.timeOff.connected], [422, undefined]);
});

test('an answer another browser brings, or one with another state, gives nobody anything', async () => {
  const copy = await connecting();
  const { state, cookie } = await begun(copy);
  const strangers = [
    await cameBack(copy, 'vikha_access=access-1', { state, code: 'code-1' }),
    await cameBack(copy, cookie, { state: `${state}x`, code: 'code-1' }),
    await cameBack(copy, 'vikha_access=access-1', { code: 'code-1' }),
  ];
  assert.deepEqual(
    [strangers.map(({ status }) => status), copy.accounts.answered, (await copy.send(PATH))[0]],
    [[200, 200, 200], [], 404],
  );
  assert.match(strangers[0]?.headers.get('Set-Cookie') ?? '', /^vikha_calendar=; Path=\/auth; Max-Age=0;/u);
});

test('AC1: only one who may edit the settings connects a calendar, and nobody who is not signed in', async () => {
  const copy = await connecting(makeEmail('nadia'));
  const refused = 'You may not edit the settings of this workspace';
  assert.deepEqual([await copy.send(PATH, 'POST'), await copy.send(PATH)], Array(2).fill([403, { error: refused }]));
  const nobody = await copy.fetched(PATH, { method: 'POST', headers: { Host: '127.0.0.1:63300' } });
  assert.deepEqual([nobody.status, copy.accounts.begun], [401, []]);
});

test('AC1: on a copy without sign-in nobody entered by name begins no calendar and is offered none', async () => {
  const app = await namedCopyApp(await openKeptCopy());
  const headers = { Host: '127.0.0.1' };
  const asked = ['POST', 'GET'].map(async (method) => {
    const answer = await app.fetch(new Request(`http://127.0.0.1${PATH}`, { method, headers }));
    return [answer.status, await answer.json()];
  });
  assert.deepEqual(await Promise.all(asked), Array(2).fill([401, { error: 'Enter first' }]));
});

test('a copy with no sign-in client of its own begins nothing, and says so', async () => {
  const copy = await connecting();
  copy.memory.connecting.accounts = () => null;
  const error = 'This copy connects no calendar: it has no sign-in client of its own';
  assert.deepEqual(await copy.send(PATH, 'POST'), [409, { error }]);
});

test('AC1: the provider’s answer at the registered address goes on to where the calendar is being connected', async () => {
  const { send, connecting: kept } = await openChangingCopy(makeCopyClient());
  const state = kept.accounts()?.returns.state('secret-9', 'https://vikha.local/auth/calendar') ?? '';
  const query = new URLSearchParams({ code: 'code-1', state });
  const sentOn = await send({ url: `http://127.0.0.1:63300/auth/back?${query.toString()}` });
  assert.deepEqual(
    [sentOn.status, sentOn.headers.get('location')],
    [302, `https://vikha.local/auth/calendar?${query.toString()}`],
  );
});
