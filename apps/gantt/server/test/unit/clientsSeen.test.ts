// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which connected AI clients a person is shown: every one for who manages the workspace, else those they let in. */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access } from '@vikha/domain';
import { test } from 'vitest';
import { clientsSeen, isLetInBy } from '../../src/domain/clientsSeen.ts';
import { makeConnection, makeEmail, makeGrantPerson } from '../factories.ts';

/** Dana's client, Omar's, and one from before clients carried a person. */
const CLIENTS = [
  makeConnection({ grant: 'of-dana', person: makeGrantPerson() }),
  makeConnection({ grant: 'of-omar', person: makeGrantPerson({ email: makeEmail('omar') }) }),
  makeConnection({ grant: 'of-nobody' }),
];

/** The grants of the clients one with this access and this email is shown. */
function shownTo(access: Access, email: string | null): string[] {
  return clientsSeen(CLIENTS, { access, email }).map(({ grant }) => grant);
}

test('AC6: a person is shown the clients they let in, and one who edits the settings every client', () => {
  const viewing: Access = { ...ROLE_TEMPLATES.manager, areas: { ...ROLE_TEMPLATES.manager.areas, settings: 'view' } };
  assert.deepEqual(
    [
      shownTo(ROLE_TEMPLATES.owner, makeEmail('nadia')),
      shownTo(ROLE_TEMPLATES.owner, null),
      shownTo(viewing, makeEmail('omar')),
      shownTo(ROLE_TEMPLATES.member, makeEmail()),
      shownTo(ROLE_TEMPLATES.client, makeEmail('priya')),
      shownTo(ROLE_TEMPLATES.member, null),
    ],
    [['of-dana', 'of-omar', 'of-nobody'], ['of-dana', 'of-omar', 'of-nobody'], ['of-omar'], ['of-dana'], [], []],
  );
});

test('whose a client is does not turn on the letter case of the address they sign in with', () => {
  assert.deepEqual(
    CLIENTS.map((client) => isLetInBy(client, makeEmail('Dana', 'Acme.example'))),
    [true, false, false],
  );
});
