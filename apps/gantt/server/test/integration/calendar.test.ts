// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time off calendar through the Google Calendar API: what is asked, how events become days and hours, who made
 * them, and the one-time consent, over a fake network and a fake browser.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { authorize, localServerFlow } from '../../src/infrastructure/calendar/consent.ts';
import { GoogleCalendar } from '../../src/infrastructure/calendar/google.ts';
import { GoogleToken, savedConsent } from '../../src/infrastructure/calendar/token.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { makeEmail } from '../factories.ts';
import { answer } from '../http.ts';

/** The calendar's id: an address Google gives a shared calendar. */
function makeCalendarId(): string {
  return 'c_abc@group.calendar.google.com';
}

/** The calendar's id. */
const CAL = makeCalendarId();

/** The consent as saved. */
const SAVED = '{"refresh_token": "r", "client_id": "c", "client_secret": "s", "type": "authorized_user"}';

/** A new folder. */
function folder(): string {
  return mkdtempSync(join(tmpdir(), 'vikha-calendar-'));
}

/** A token over a sender answering the token endpoint, then each page in turn; the requests kept. */
function tokenWith(...pages: HttpAnswer[]): readonly [GoogleToken, HttpRequest[]] {
  const asked: HttpRequest[] = [];
  const file = join(folder(), 'token.json');
  writeFileSync(file, SAVED);
  const send = (request: HttpRequest): Promise<HttpAnswer> => {
    asked.push(request);
    if (request.method === 'POST') return Promise.resolve(answer({ access_token: 'a1', expires_in: 3600 }));
    return Promise.resolve(pages.shift() ?? answer({}));
  };
  return [new GoogleToken(savedConsent(file), send), asked];
}

/** A calendar event over (start, end); its creator and status may be given. */
function makeEvent(
  summary: string,
  span: readonly [object, object],
  over: { creator?: string; status?: string } = {},
): object {
  return {
    id: `id of ${summary}`,
    status: over.status ?? 'confirmed',
    summary,
    creator: { email: over.creator ?? makeEmail('Dana.D') },
    start: span[0],
    end: span[1],
  };
}

/** A timed appointment in Brussels time, five hours. */
const APPOINTMENT = [
  { dateTime: '2026-12-02T15:00:00+01:00', timeZone: 'Europe/Brussels' },
  { dateTime: '2026-12-02T20:00:00+01:00' },
] as const;

/** The two pages of the calendar the first tests read. */
function twoPages(): HttpAnswer[] {
  return [
    answer({
      items: [makeEvent('Day off — Pat', [{ date: '2026-12-02' }, { date: '2026-12-04' }])],
      nextPageToken: 'p2',
    }),
    answer({
      items: [
        makeEvent('Appointment with doctor ', APPOINTMENT),
        makeEvent('Moved', [{ date: '2026-12-09' }, { date: '2026-12-10' }], { status: 'cancelled' }),
      ],
    }),
  ];
}

test('events over every page, with their creator and hours', async () => {
  const [token] = tokenWith(...twoPages());
  assert.deepEqual(await new GoogleCalendar(CAL, token, 'Europe/Kyiv').events(), [
    {
      ...{ id: 'id of Day off — Pat', summary: 'Day off — Pat', creator: 'dana.d@acme.example' },
      ...{ first: '2026-12-02', last: '2026-12-03', hours: null },
    },
    {
      id: 'id of Appointment with doctor ',
      summary: 'Appointment with doctor ',
      creator: 'dana.d@acme.example',
      first: '2026-12-02',
      last: '2026-12-02',
      hours: 5,
    },
  ]);
});

test('each page is asked with the token, the next page by its token', async () => {
  const [token, asked] = tokenWith(...twoPages());
  const calendar = new GoogleCalendar(CAL, token, 'Europe/Kyiv');
  await calendar.events();
  assert.equal(calendar.key, CAL);
  const reads = asked.filter((r) => r.method === 'GET').map((r) => new URL(r.url));
  const [first, second] = reads;
  assert.equal(
    `${first?.origin ?? ''}${first?.pathname ?? ''}`,
    'https://www.googleapis.com/calendar/v3/calendars/c_abc%40group.calendar.google.com/events',
  );
  const pages = [
    first?.searchParams.get('singleEvents'),
    first?.searchParams.get('maxResults'),
    first?.searchParams.get('pageToken'),
    second?.searchParams.get('pageToken'),
  ];
  assert.deepEqual(pages, ['true', '2500', null, 'p2']);
  assert.deepEqual(
    [asked.filter((r) => r.method === 'POST').length, asked[1]?.headers],
    [1, { Authorization: 'Bearer a1' }],
  );
});

test('a timed event over midnight covers both days whole', async () => {
  const [token] = tokenWith(
    answer({
      items: [
        makeEvent('Trip', [{ dateTime: '2026-12-02T22:00:00+02:00' }, { dateTime: '2026-12-03T10:00:00+02:00' }]),
        makeEvent('Instant', [{ dateTime: '2026-12-05T10:00:00+02:00' }, { dateTime: '2026-12-05T10:00:00+02:00' }]),
        makeEvent('No time', [{}, {}]),
      ],
    }),
  );
  assert.deepEqual(await new GoogleCalendar(CAL, token, 'Europe/Kyiv').events(), [
    {
      ...{ id: 'id of Trip', summary: 'Trip', creator: 'dana.d@acme.example' },
      ...{ first: '2026-12-02', last: '2026-12-03', hours: null },
    },
    {
      ...{ id: 'id of Instant', summary: 'Instant', creator: 'dana.d@acme.example' },
      ...{ first: '2026-12-05', last: '2026-12-05', hours: 0 },
    },
  ]);
});

test('an error answer throws', async () => {
  const [token] = tokenWith(answer('no', 401));
  await assert.rejects(new GoogleCalendar(CAL, token, 'Europe/Kyiv').events(), /HTTP 401/);
});

test('the access token is kept until a minute before it expires', async () => {
  const file = join(folder(), 'token.json');
  writeFileSync(file, SAVED);
  let now = 0;
  const asked: HttpRequest[] = [];
  const send = (request: HttpRequest): Promise<HttpAnswer> => (
    asked.push(request),
    Promise.resolve(answer({ access_token: `t${String(asked.length)}`, expires_in: 120 }))
  );
  const token = new GoogleToken(savedConsent(file), send, () => now);
  assert.deepEqual([await token.access(), await token.access()], ['t1', 't1']);
  now = 61_000;
  assert.equal(await token.access(), 't2');
  const [first] = asked;
  assert.deepEqual(
    [first?.body, first?.url],
    ['client_id=c&client_secret=s&refresh_token=r&grant_type=refresh_token', 'https://oauth2.googleapis.com/token'],
  );
});

test('authorize saves the token for the owner only', async () => {
  const dir = folder();
  const files = { client: join(dir, 'client.json'), token: join(dir, 'token.json') };
  writeFileSync(files.token, 'old', { mode: 0o644 });
  const asked: [string, number][] = [];
  await authorize(files, 8765, (client, port) => (asked.push([client, port]), Promise.resolve(SAVED)));
  assert.deepEqual([asked, readFileSync(files.token, 'utf8')], [[[files.client, 8765]], SAVED]);
  assert.equal(statSync(files.token).mode & 0o777, 0o600);
});

test('authorize prints the token and writes no file when the token is to go to standard output', async () => {
  const dir = folder();
  const printed: string[] = [];
  const files = { client: join(dir, 'client.json'), token: '-', print: (text: string) => printed.push(text) };
  await authorize(files, 8765, () => Promise.resolve(SAVED));
  assert.deepEqual([printed, existsSync('-'), readdirSync(dir)], [[`${SAVED}\n`], false, []]);
});

/** A client file to run the flow with; the flow is given port 0, so it takes a free port itself (#334). */
function flowSetup(): readonly [string, number] {
  const client = join(folder(), 'client.json');
  writeFileSync(client, JSON.stringify({ installed: { client_id: 'c', client_secret: 's' } }));
  return [client, 0];
}

/**
 * A browser that opens the redirect the consent's address names, with the query built from that address, once the
 * address is said.
 */
function browserOn(query: (asked: URL) => string): {
  say: (line: string) => void;
  asked: URL[];
  opened: Promise<Response>;
} {
  const opening = Promise.withResolvers<Response>();
  const asked: URL[] = [];
  const say = (line: string): void => {
    const address = new URL(line.split('\n')[1] ?? '');
    asked.push(address);
    opening.resolve(fetch(`${address.searchParams.get('redirect_uri') ?? ''}?${query(address)}`));
  };
  return { say, asked, opened: opening.promise };
}

test('the consent comes back from the browser and is exchanged for a refresh token', async () => {
  const [client, port] = flowSetup();
  const sent: HttpRequest[] = [];
  const send = (request: HttpRequest): Promise<HttpAnswer> => {
    sent.push(request);
    return Promise.resolve(answer({ access_token: 'a', refresh_token: 'r' }));
  };
  const browser = browserOn((asked) => `code=k&state=${asked.searchParams.get('state') ?? ''}`);
  const saved: unknown = JSON.parse(await localServerFlow(client, port, { send, say: browser.say }));
  assert.equal((await browser.opened).status, 200);
  assert.deepEqual(saved, {
    token: 'a',
    refresh_token: 'r',
    token_uri: 'https://oauth2.googleapis.com/token',
    client_id: 'c',
    client_secret: 's',
    scopes: ['https://www.googleapis.com/auth/calendar.events.readonly'],
    type: 'authorized_user',
  });
  assert.match(
    sent[0]?.body ?? '',
    /^code=k&client_id=c&client_secret=s&redirect_uri=http%3A%2F%2Flocalhost%3A\d+%2F&grant_type=authorization_code&code_verifier=/u,
  );
  assert.equal(browser.asked[0]?.searchParams.get('code_challenge_method'), 'S256');
  const exchangedOn = new URLSearchParams(sent[0]?.body ?? '').get('redirect_uri');
  assert.equal(exchangedOn, browser.asked[0].searchParams.get('redirect_uri'));
  assert.notEqual(exchangedOn, 'http://localhost:0/');
});

test('a refused consent fails the flow', async () => {
  const [client, port] = flowSetup();
  const browser = browserOn(() => 'error=access_denied');
  const flow = localServerFlow(client, port, { send: () => Promise.resolve(answer({})), say: browser.say });
  await assert.rejects(flow, /the consent was not given: access_denied/);
  assert.equal((await browser.opened).status, 400);
});

test('a code that comes back with another state fails the flow as no code', async () => {
  const [client, port] = flowSetup();
  const browser = browserOn(() => 'code=k&state=forged');
  const flow = localServerFlow(client, port, { send: () => Promise.resolve(answer({})), say: browser.say });
  await assert.rejects(flow, /the consent was not given: no code/);
  const opened = await browser.opened;
  assert.deepEqual([opened.status, await opened.text()], [400, 'No consent given.']);
});

test('a port another program holds fails the flow before any address is said', async () => {
  const [client] = flowSetup();
  const holder = createServer();
  await new Promise<void>((resolve) => holder.listen(0, '0.0.0.0', resolve));
  const address = holder.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const said: string[] = [];
  const flow = localServerFlow(client, port, {
    send: () => Promise.resolve(answer({})),
    say: (line) => said.push(line),
  });
  await assert.rejects(flow, /EADDRINUSE/);
  holder.close();
  assert.deepEqual(said, []);
});
