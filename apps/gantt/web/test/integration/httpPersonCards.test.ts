// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card and the viewer's notes over HTTP (#12), as the card's window hands them back: what the card says is
 * posted over the history it was opened with, the person comes back as the viewer sees them, and a refusal with the
 * server's reason.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError } from '../../src/application/ports.ts';
import type { WindowCardChange, WindowPerson } from '../../src/application/personCards.ts';
import { httpNotes } from '../../src/infrastructure/httpNotes.ts';
import { httpPersonCards } from '../../src/infrastructure/httpPersonCards.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';

/** How Pat is reached and what they do. */
const CONTACTS = { role: 'Lead', email: makeEmail('pat'), chat: '@pat', tz: 'Europe/Kyiv' };

/** The change the window sends. */
const CHANGE: WindowCardChange = { action: 'person.edit', by: 'dev-1', comment: '', summary: 'Role: Lead' };

/** Pat with a card changed once. */
function makePat(over: Partial<WindowPerson> = {}): WindowPerson {
  const line = { ...CHANGE, by: 'dev-1', at: '2026-12-03T14:05' };
  return { id: 'pm/1', name: 'Pat', short: 'P', norm: 40, card: { ...CONTACTS, log: [line] }, ...over };
}

/** What is posted of a card opened with this many changes. */
function posted(card: object, seen: number): string {
  return `POST /api/people/pm%2F1/card ${JSON.stringify({ seen, card, change: CHANGE })}`;
}

void test('AC1 AC6: a card is posted over the history it was opened with, and the person comes back as kept', async () => {
  const kept = makePat({ name: 'Pat M', card: { ...CONTACTS, role: 'Head' } });
  const server = fakeServer(200, { person: kept });
  const saved = await httpPersonCards(server.fetchFn).save(makePat({ hoursMonth: 120 }), CHANGE);
  assert.deepEqual(saved, { ...kept, hoursMonth: 120 });
  assert.deepEqual(server.calls, [posted(CONTACTS, 1)]);
});

void test('AC2: the agreement is posted when the window has it, and a first card with nothing said as empty', async () => {
  const server = fakeServer(200, { person: makePat() });
  const store = httpPersonCards(server.fetchFn);
  const agreement = { contract: 'contractor', contractFrom: '2026-01-01', contractTo: null, terms: 'x' } as const;
  await store.save(makePat({ card: { ...CONTACTS, ...agreement } }), CHANGE);
  const { card: _card, ...bare } = makePat();
  await store.save(bare, CHANGE);
  const nothing = { role: '', email: '', chat: '', tz: '' };
  assert.deepEqual(server.calls, [posted({ ...CONTACTS, ...agreement }, 0), posted(nothing, 0)]);
});

void test('#424 AC2: the weeks a person works are posted with the card, an emptied list too', async () => {
  const server = fakeServer(200, { person: makePat() });
  const store = httpPersonCards(server.fetchFn);
  const weeks = [{ from: '2026-12-28', hours: [10, 10, 10, 10, 0, 0, 0] }];
  await store.save(makePat({ weeks }), CHANGE);
  await store.save(makePat({ weeks: [] }), CHANGE);
  assert.deepEqual(server.calls, [posted({ ...CONTACTS, weeks }, 1), posted({ ...CONTACTS, weeks: [] }, 1)]);
});

void test('#425 AC5: the countries set for a person are posted with the card, the workspace’s chosen again too', async () => {
  const server = fakeServer(200, { person: makePat() });
  const countries = [
    { from: '2026-12-07', country: 'PL' },
    { from: '2027-01-04', country: null },
  ];
  await httpPersonCards(server.fetchFn).save(makePat({ countries }), CHANGE);
  assert.deepEqual(server.calls, [posted({ ...CONTACTS, countries }, 1)]);
});

void test('#426 AC1: the days of leave a year are posted with the card, cleared ones too, and none when the window has none', async () => {
  const server = fakeServer(200, { person: makePat() });
  const store = httpPersonCards(server.fetchFn);
  await store.save(makePat({ leave: { days: 24 } }), CHANGE);
  await store.save(makePat({ leave: null }), CHANGE);
  await store.save(makePat(), CHANGE);
  assert.deepEqual(server.calls, [
    posted({ ...CONTACTS, leave: { days: 24 } }, 1),
    posted({ ...CONTACTS, leave: null }, 1),
    posted(CONTACTS, 1),
  ]);
});

void test('AC4 AC6: a refusal is said with the server’s reason, one over a newer history as a conflict', async () => {
  const refused = (status: number, error: string): Promise<WindowPerson> =>
    httpPersonCards(fakeServer(status, { error }).fetchFn).save(makePat(), CHANGE);
  await assert.rejects(refused(403, 'You may not edit people'), /You may not edit people/);
  await assert.rejects(refused(409, 'The card changed'), ConflictError);
  await assert.rejects(httpPersonCards(fakeServer(200, {}).fetchFn).save(makePat(), CHANGE), /HTTP 200/);
});

void test('AC5: the viewer’s notes are read, and one is kept or emptied by the person it is on', async () => {
  const note = { text: 'Likes a call', at: '2026-12-03T14:05' };
  const reading = fakeServer(200, { notes: { 'pm-1': note } });
  assert.deepEqual(await httpNotes(reading.fetchFn).read(), { 'pm-1': note });
  const [keeping, emptying] = [fakeServer(200, { note }), fakeServer(200, { note: null })];
  await httpNotes(keeping.fetchFn).keep('pm-1', 'Likes a call');
  await httpNotes(emptying.fetchFn).keep('pm-1', '');
  assert.deepEqual(
    [...reading.calls, ...keeping.calls, ...emptying.calls],
    [
      'GET /api/notes',
      `PUT /api/notes ${JSON.stringify({ person: 'pm-1', text: 'Likes a call' })}`,
      `PUT /api/notes ${JSON.stringify({ person: 'pm-1', text: '' })}`,
    ],
  );
});

void test('AC5: notes the server refuses to read or keep are refused with its reason', async () => {
  const refusing = httpNotes(fakeServer(422, { error: 'a note is up to 5000 characters' }).fetchFn);
  await assert.rejects(refusing.keep('pm-1', 'x'), /up to 5000 characters/);
  await assert.rejects(refusing.read(), /up to 5000 characters/);
  await assert.rejects(httpNotes(fakeServer(200, {}).fetchFn).read(), /HTTP 200/);
});
