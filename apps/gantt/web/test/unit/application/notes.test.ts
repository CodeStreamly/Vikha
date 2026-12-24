// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The viewer's own notes on people as the page holds them (#12): read before the first draw, and with no place for them
 * while they could not be read, so none is written over one nobody saw.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OwnNotes, type NotesStore } from '../../../src/application/notes.ts';
import { reporter } from '../../fixtures.ts';

/** The note on Pat. */
const NOTES = { 'pm-1': { text: 'Likes a call', at: '2026-12-03T14:05' } };

/** A store that reads so and writes each note kept to `kept`. */
function makeStore(read: NotesStore['read'], kept: string[] = []): NotesStore {
  const keep: NotesStore['keep'] = (person, text) => {
    kept.push(`${person}: ${text}`);
    return Promise.resolve();
  };
  return { read, keep };
}

void test('AC5: the notes read are given with their save', async () => {
  const kept: string[] = [];
  const notes = new OwnNotes(makeStore(() => Promise.resolve(NOTES), kept));
  await notes.open(reporter());
  const { personNotes, onNoteSave } = notes.props();
  await onNoteSave?.('dev-1', 'Mine');
  assert.deepEqual([personNotes, kept], [NOTES, ['dev-1: Mine']]);
});

void test('AC5: notes not read yet, or that could not be read, have no place on a card, and the failure is reported', async () => {
  const [reported, notes] = [reporter(), new OwnNotes(makeStore(() => Promise.reject(new Error('HTTP 500'))))];
  const before = notes.props();
  await notes.open(reported);
  assert.deepEqual([before, notes.props()], [{}, {}]);
  assert.deepEqual(reported.reports, [['HTTP 500', { action: 'read the notes on people' }]]);
});
