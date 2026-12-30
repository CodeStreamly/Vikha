// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The choice of an AI client's workspaces kept in a tab: once, whole, and only one the page can read. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tabAwayChoice } from '../../src/infrastructure/tabAwayChoice.ts';
import { makeAway } from '../connecting.ts';
import { makeEmail, reporter } from '../fixtures.ts';

/** The moment the page's clock starts at. */
const NOW = Date.parse('2026-12-03T18:00:00Z');

/**
 * A tab's storage with this text kept under every name asked for, on a page whose clock is `clock.at`; `kept` holds what
 * stands in it, `seen` what was reported.
 */
function makeTab(text: string | null = null) {
  const kept = new Map<string, string>(text === null ? [] : [['vikha.awayChoice', text]]);
  const tab = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  const [clock, seen] = [{ at: NOW }, reporter()];
  return { kept, clock, seen, store: tabAwayChoice(tab, { clock: () => new Date(clock.at), reporter: seen }) };
}

/** The action a choice that cannot be read is reported with. */
const ACTION = { action: 'read the choice kept over a sign-in' };

void test('AC1: a choice is taken as it was kept, once', () => {
  const { store, kept } = makeTab();
  const came = { hasSignedIn: true, email: makeEmail(), workspace: 'lumen-1' };
  store.keep(makeAway({ came }));
  assert.deepEqual([[...kept.keys()], store.take(), store.take()], [['vikha.awayChoice'], makeAway({ came }), null]);
});

void test('AC1: a choice from the consent window, for a workspace this browser does not know, keeps what it does not name', () => {
  const { store } = makeTab();
  const away = makeAway({ client: null, asked: null, workspace: null });
  store.keep(away);
  assert.deepEqual(store.take(), away);
});

/** What an older page may have kept, and what is no choice at all. */
const UNREAD: readonly object[] = [
  { ...makeAway(), at: undefined },
  { ...makeAway(), page: 7 },
  { ...makeAway(), live: 'acme-1' },
  { ...makeAway(), live: [7] },
  { ...makeAway(), chosen: undefined },
  { ...makeAway(), chosen: [{ id: 'acme-1', rights: 'all' }] },
  { ...makeAway(), chosen: [{ rights: 'read' }] },
];

void test('a choice the page cannot read is none, is let go and is reported', () => {
  const read = UNREAD.map((one) => {
    const { store, kept, seen } = makeTab(JSON.stringify({ at: NOW, ...one }));
    return [store.take(), kept.size, seen.reports];
  });
  assert.deepEqual(
    read,
    UNREAD.map(() => [null, 0, [['The choice kept in this tab cannot be read', ACTION]]]),
  );
});

void test('a text cut short in the tab is no choice, is let go and is reported', () => {
  const { store, kept, seen } = makeTab('{"page":');
  assert.deepEqual([store.take(), kept.size, seen.reports.map(([, context]) => context)], [null, 0, [ACTION]]);
});

void test('a tab with no choice in it has none, which is no fault', () => {
  const { store, seen } = makeTab();
  assert.deepEqual([store.take(), seen.reports], [null, []]);
});

void test('AC1: a choice that waited an hour is taken up still, one that waited longer is let go', () => {
  const taken = [3_600_000, 3_600_001].map((waited) => {
    const { store, clock, kept, seen } = makeTab();
    store.keep(makeAway());
    clock.at += waited;
    return [store.take(), kept.size, seen.reports];
  });
  assert.deepEqual(taken, [
    [makeAway(), 0, []],
    [null, 0, []],
  ]);
});

void test('an end of a sign-in that does not say whether one was made is none', () => {
  const { store } = makeTab(JSON.stringify({ at: NOW, ...makeAway(), came: { hasSignedIn: 'yes' } }));
  assert.equal(store.take()?.came, null);
});
