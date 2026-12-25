// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's factories of who signed in: a person of a session, the tracker's people offered to them and a workspace
 * they entered, each fresh on every call, an override changing only its field, the emails drawn.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameUnderTwoSeeds } from '@vikha/domain/testing';
import { makeMatchOffer, makeRights, makeSignedInPerson, makeWorkspaceRow } from '../signingIn.ts';

void test('a person signed in is Dana, dev-1 in the team and its owner, and an override changes only its field', () => {
  const rights = { 'rights.role': 'owner', 'rights.access': {}, 'rights.state': 'active' };
  const typed = { name: 'Dana Reyes', member: 'dev-1', role: 'owner', picture: null, ...rights };
  assert.deepEqual(sameUnderTwoSeeds(makeSignedInPerson), typed);
  assert.deepEqual(
    sameUnderTwoSeeds(() => makeSignedInPerson({ member: null })),
    { ...typed, member: null },
  );
  assert.deepEqual(makeRights({ role: 'member' }), { role: 'member', access: {}, state: 'active' });
  assert.notEqual(makeSignedInPerson(), makeSignedInPerson());
});

void test('a match offer is Trackly’s Dana and Pat, nobody matched and asked; fresh each call, an override its field only', () => {
  const offer = makeMatchOffer();
  assert.deepEqual(
    [offer, offer === makeMatchOffer(), makeMatchOffer({ current: 'pm-1' })],
    [
      {
        tracker: 'Trackly',
        people: [
          { id: 'dev-1', name: 'Dana' },
          { id: 'pm-1', name: 'Pat' },
        ],
        current: null,
        asks: true,
      },
      false,
      { ...makeMatchOffer(), current: 'pm-1' },
    ],
  );
});

void test('a workspace row is Acme, open, entered by its owner alone, in last on 7 December; fresh each call, an override its field only', () => {
  const [typed, closed] = [makeWorkspaceRow, () => makeWorkspaceRow({ current: false })].map(sameUnderTwoSeeds);
  assert.deepEqual(typed, {
    ...{ id: 'ws-1', name: 'Acme', role: 'owner', current: true, expired: false },
    ...{ logo: null, url: null, person: null, members: 1, lastIn: '2026-12-07' },
  });
  assert.deepEqual(closed, { ...typed, current: false });
  assert.notEqual(makeWorkspaceRow(), makeWorkspaceRow());
});
