// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces a browser knows, offered to an AI client: one the person left while they were read is not among them,
 * and a consent keeps a place only where the client is let in or leaves.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  chosenPlaces,
  knownWorkspaces,
  offersOf,
  standingOffers,
  type Offer,
} from '../../src/application/knownWorkspaces.ts';
import type { SwitcherRow } from '../../src/application/switcher.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeEmail, makeGrant, makeGrantPerson } from '../factories.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeHeldSignIn, makeMembership } from '../switching.ts';

/** Acme's row as the switcher gives it to its owner. */
function makeRow(over: Partial<SwitcherRow> = {}): SwitcherRow {
  return {
    ...{ id: 'workspace-1', name: 'Acme', address: 'acme', logo: null, email: null, person: 'Dana' },
    ...{ role: 'owner', members: 1, lastIn: null, current: false, expired: false },
    ...over,
  };
}

test('a workspace the person left while the rows were read is not known; the others are, by the role read last', async () => {
  const person = makeSignedIn({ email: makeEmail('Dana') });
  const switcher = {
    rows: () => Promise.resolve([makeRow(), makeRow({ id: 'quill-1' })]),
    enteredBy: (_: unknown, id: string) =>
      Promise.resolve(id === 'quill-1' ? null : { at: 0, person, workspace: makeMembership({ role: 'member' }) }),
  };
  const known = await knownWorkspaces(switcher, [makeHeldSignIn()]);
  assert.deepEqual(
    known.map(({ row, by }) => [row.id, row.role, by]),
    [['workspace-1', 'member', makeGrantPerson()]],
  );
});

test('a sign-in that ran out acts as whom the browser kept: the account in lower case, or the name entered', async () => {
  const [account, name] = [{ email: makeEmail('Dana'), person: null }, { person: 'Omar' }];
  const rows = [account, name].map((whose) => makeRow({ ...whose, expired: true }));
  const known = await knownWorkspaces(
    { rows: () => Promise.resolve(rows), enteredBy: () => Promise.resolve(null) },
    [],
  );
  assert.deepEqual(
    known.map(({ by }) => by),
    [
      { email: makeEmail(), name: '' },
      { email: nameEmail('Omar'), name: 'Omar' },
    ],
  );
});

test('a workspace neither chosen nor held by the client is no place of the consent; one it has and was not chosen is left', () => {
  const by = makeGrantPerson();
  const offers: readonly Offer[] = [
    { row: makeRow(), by, rights: null },
    { row: makeRow({ id: 'quill-1' }), by, rights: 'read' },
    { row: makeRow({ id: 'lumen-1' }), by, rights: null },
  ];
  assert.deepEqual(chosenPlaces(offers, [{ workspace: 'workspace-1', rights: 'propose' }]), [
    { workspace: 'workspace-1', rights: 'propose', person: by },
    { workspace: 'quill-1', rights: null, person: by },
  ]);
});

test('AC5: of two grants of one person in a workspace the last started tells what the client may do', () => {
  const by = makeGrantPerson();
  const grants = [makeGrant({ rights: 'read', person: by }), makeGrant({ rights: 'propose', person: by })];
  assert.deepEqual(
    offersOf([{ row: makeRow(), by }], grants).map(({ rights }) => rights),
    ['propose'],
  );
});

test('AC5: a sign-in that ran out tells only of a connection a live one’s person gave as well', () => {
  const [dana, omar] = [makeGrantPerson(), makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' })];
  const known = [
    { row: makeRow(), by: dana },
    { row: makeRow({ id: 'quill-1', expired: true }), by: omar },
    { row: makeRow({ id: 'lumen-1', expired: true }), by: omar },
  ];
  const grants = [
    makeGrant({ person: dana }),
    makeGrant({ workspace: 'quill-1', person: omar }),
    makeGrant({ workspace: 'lumen-1', person: omar, connection: 'client-9' }),
  ];
  assert.deepEqual(
    standingOffers(known, grants).map(({ rights }) => rights),
    ['read', 'read', null],
  );
});
