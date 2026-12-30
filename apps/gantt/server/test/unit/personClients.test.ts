// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Whose an AI client's connection is: only theirs who gave a live grant of it in a workspace they are signed in to now. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { KnownWorkspace } from '../../src/application/knownWorkspaces.ts';
import { actingIn, personClient, personClients } from '../../src/application/personClients.ts';
import type { Grant, GrantPerson } from '../../src/domain/access.ts';
import { connected } from '../access.ts';
import { makeEmail, makeGrant, makeGrantPerson } from '../factories.ts';
import { makeSwitcherRow } from '../switching.ts';

/** A workspace the browser knows, Dana acting there unless told who. */
function makeKnownPlace(id: string, by: GrantPerson | null = makeGrantPerson(), isOver = false): KnownWorkspace {
  return { row: makeSwitcherRow({ id, expired: isOver }), by };
}

/** The grant of this connection in this workspace, Dana's unless told whose. */
function makeGiven(connection: string, workspace: string, person: GrantPerson | null = makeGrantPerson()): Grant {
  return makeGrant({ id: `${connection}-${workspace}`, connection, workspace, person });
}

test('AC5: a connection is theirs by a grant they gave in the very workspace they are signed in to', () => {
  const grants = [makeGiven('client-2', 'quill-1')];
  const omar = makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' });
  const theirs = [
    [makeKnownPlace('workspace-1'), makeKnownPlace('quill-1')],
    [makeKnownPlace('workspace-1')],
    [makeKnownPlace('workspace-1'), makeKnownPlace('quill-1', omar)],
    [makeKnownPlace('workspace-1'), makeKnownPlace('quill-1', makeGrantPerson(), true)],
  ].map((known) => personClient(known, grants)?.proof.id);
  assert.deepEqual(theirs, ['client-2-quill-1', undefined, undefined, undefined]);
});

test('AC5: a connection whose first workspace this browser does not know is theirs by a later one', () => {
  const grants = [makeGiven('client-2', 'workspace-1'), makeGiven('client-2', 'quill-1')];
  const theirs = personClient([makeKnownPlace('quill-1')], grants);
  assert.deepEqual([theirs?.proof.workspace, theirs?.grants.length], ['quill-1', 2]);
});

test('a client nobody is named for is nobody’s, on a copy without sign-in too', () => {
  assert.equal(personClient([makeKnownPlace('workspace-1', null)], [makeGiven('client-2', 'workspace-1', null)]), null);
});

test('AC5: each connection comes with its own grants alone', () => {
  const known = [makeKnownPlace('workspace-1'), makeKnownPlace('quill-1')];
  const grants = [
    makeGiven('client-2', 'workspace-1'),
    makeGiven('client-3', 'quill-1'),
    makeGiven('client-2', 'quill-1'),
  ];
  assert.deepEqual(
    personClients(known, grants).map((one) => [one.proof.connection, one.grants.map(({ workspace }) => workspace)]),
    [
      ['client-2', ['workspace-1', 'quill-1']],
      ['client-3', ['quill-1']],
    ],
  );
});

test('where nobody is signed in no connection is looked for', async () => {
  const { connections, store } = await connected();
  store.letInBy = () => Promise.reject(new Error('read'));
  assert.deepEqual(await connections.letInBy([]), []);
});

test('a connection of somebody who is not signed in here is none of theirs', () => {
  const omar = makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' });
  const grants = [makeGiven('client-2', 'workspace-1', omar), makeGiven('client-3', 'workspace-1')];
  const theirs = personClients([makeKnownPlace('workspace-1')], grants);
  assert.deepEqual(
    theirs.map(({ proof }) => proof.connection),
    ['client-3'],
  );
});

test('a client is moved for whoever is named in a workspace, a sign-in that ran out too, and for nobody else', () => {
  const known = [
    makeKnownPlace('workspace-1'),
    makeKnownPlace('quill-1', null),
    makeKnownPlace('lumen-1', undefined, true),
  ];
  assert.deepEqual(actingIn(known), [
    { workspace: 'workspace-1', person: makeGrantPerson() },
    { workspace: 'lumen-1', person: makeGrantPerson() },
  ]);
});
