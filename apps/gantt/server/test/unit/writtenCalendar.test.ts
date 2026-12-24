// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Writing into a Google calendar (#427): the event of a time off as it is sent, one written before or deleted since,
 * one that goes, and what counts as refused and as no answer.
 *
 * @remarks
 * Google is answers in turn (`test/http.ts`), the first of them the access token; nothing is sent anywhere.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { EventChange } from '../../src/domain/shownTimeOff.ts';
import { ownEventId, writtenFor } from '../../src/infrastructure/calendar/ownEvents.ts';
import { GoogleToken } from '../../src/infrastructure/calendar/token.ts';
import { writtenCalendar } from '../../src/infrastructure/calendar/written.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { answer, answersInTurn } from '../http.ts';
import { FIRST_ID } from '../timeOff.ts';

/** The events of the calendar `team/1`. */
const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/team%2F1/events';

/** The id of the event of the first time off. */
const OWN_ID = 'vikha00000000000040008000000000000001';

/** Dana's leave of 7 to 31 Dec 2026, written. */
const WRITE: EventChange = {
  kind: 'write',
  away: { off: FIRST_ID, title: 'Dana — away', first: '2026-12-07', last: '2026-12-31' },
};

/** Somebody else's event, removed. */
const REMOVE: EventChange = { kind: 'remove', event: 'event/1', offs: [FIRST_ID] };

/** The change asked of a calendar that answers these in turn: whether it was made, and what was sent after the token. */
async function asking(change: EventChange, ...answers: HttpAnswer[]): Promise<readonly [boolean, HttpRequest[]]> {
  const [send, asked] = answersInTurn(answer({ access_token: 'access-1' }), ...answers);
  const token = new GoogleToken(
    { refresh_token: 'r', client_id: 'c', client_secret: 's', token_uri: 'https://t.example' },
    send,
  );
  const isMade = await writtenCalendar('team/1', token, 'Europe/Kyiv').change(change);
  return [isMade, asked.slice(1)];
}

/** Whether the change was made for each of these statuses. */
function madeWith(change: EventChange, ...statuses: readonly number[]): Promise<boolean[]> {
  return Promise.all(statuses.map(async (status) => (await asking(change, answer('', status)))[0]));
}

test('AC1: time off is an event of whole days that keeps nobody busy, reminds nobody and is written to nobody', async () => {
  const [isMade, [request, ...more]] = await asking(WRITE, answer({}));
  assert.deepEqual([isMade, more, request?.method], [true, [], 'POST']);
  assert.equal(request?.url, `${EVENTS}?sendUpdates=none`);
  assert.deepEqual(request.headers, { Authorization: 'Bearer access-1', 'Content-Type': 'application/json' });
  assert.deepEqual(JSON.parse(request.body ?? ''), {
    ...{ id: OWN_ID, summary: 'Dana — away', status: 'confirmed', transparency: 'transparent' },
    ...{ start: { date: '2026-12-07' }, end: { date: '2027-01-01' }, reminders: { useDefault: false } },
  });
});

test('AC1 AC3: one written before, or deleted since, is put whole in its place', async () => {
  const [isMade, sent] = await asking(WRITE, answer('taken', 409), answer({}));
  assert.deepEqual(
    [isMade, sent.map(({ method, url }) => [method, url])],
    [
      true,
      [
        ['POST', `${EVENTS}?sendUpdates=none`],
        ['PUT', `${EVENTS}/${OWN_ID}?sendUpdates=none`],
      ],
    ],
  );
  assert.equal(sent[0]?.body, sent[1]?.body);
  const refused = await Promise.all(
    [400, 403].map(async (status) => (await asking(WRITE, answer('taken', 409), answer('no', status)))[0]),
  );
  assert.deepEqual(refused, [false, false]);
});

test('AC1: an event goes, and one that is gone already is as good as removed', async () => {
  const headers = { Authorization: 'Bearer access-1', 'Content-Type': 'application/json' };
  const url = `${EVENTS}/event%2F1?sendUpdates=none`;
  assert.deepEqual(await asking(REMOVE, answer('', 204)), [true, [{ method: 'DELETE', url, headers, timeout: 20 }]]);
  assert.deepEqual(await madeWith(REMOVE, 404, 410), [true, true]);
});

test('AC5: what the calendar refuses is not made; no access, too many requests and its own fault are no answer', async () => {
  assert.deepEqual(
    [await madeWith(WRITE, 400, 403, 404), await madeWith(REMOVE, 400, 403)],
    [
      [false, false, false],
      [false, false],
    ],
  );
  await assert.rejects(madeWith(WRITE, 401), { message: 'HTTP 401 for https://www.googleapis.com' });
  await assert.rejects(madeWith(REMOVE, 429), /HTTP 429/);
  await assert.rejects(madeWith(WRITE, 500), /HTTP 500/);
});

test('an event says which time off it was written for, each day of one made to repeat too, and no other event does', () => {
  assert.equal(ownEventId(FIRST_ID), OWN_ID);
  assert.deepEqual([OWN_ID, `${OWN_ID}_20261214`].map(writtenFor), [FIRST_ID, FIRST_ID]);
  assert.deepEqual([`x${OWN_ID}`, `${OWN_ID}0`, 'vikha', 'event-1'].map(writtenFor), [null, null, null, null]);
});

test('AC1: the calendar is read as any other, its own events told apart', async () => {
  const day = { start: { date: '2026-12-07' }, end: { date: '2026-12-08' } };
  const items = [
    { id: OWN_ID, summary: 'Dana — away', ...day },
    { id: 'event-1', summary: 'Pat away', ...day },
  ];
  const [send] = answersInTurn(answer({ access_token: 'access-1' }), answer({ items }));
  const token = new GoogleToken(
    { refresh_token: 'r', client_id: 'c', client_secret: 's', token_uri: 'https://t.example' },
    send,
  );
  const calendar = writtenCalendar('team/1', token, 'Europe/Kyiv');
  const found = (await calendar.events()).map((event) => [event.id, 'wrote' in event ? event.wrote : 'nobody']);
  assert.deepEqual(
    [calendar.key, found],
    [
      'team/1',
      [
        [OWN_ID, FIRST_ID],
        ['event-1', 'nobody'],
      ],
    ],
  );
});
