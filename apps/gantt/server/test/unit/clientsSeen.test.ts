// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which connected AI clients a person is shown: every one for who manages the workspace, else those they let in. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { clientsSeen, isLetInBy } from '../../src/domain/clientsSeen.ts';
import { makeConnection, makeEmail, makeGrantPerson } from '../factories.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { makeRights, rightsBy } from '../rights.ts';
import type { Rights } from '../../src/domain/rights.ts';

/** Dana's client, Omar's, and one from before clients carried a person. */
const CLIENTS = [
  makeConnection({ grant: 'of-dana', person: makeGrantPerson() }),
  makeConnection({ grant: 'of-omar', person: makeGrantPerson({ email: makeEmail('omar') }) }),
  makeConnection({ grant: 'of-nobody' }),
];

/** The grants of the clients one with these rights and this email is shown. */
function shownTo(rights: Rights, email: string | null): string[] {
  return clientsSeen(CLIENTS, { rights, email }).map(({ grant }) => grant);
}

test('AC6: a person is shown the clients they let in, and one who edits the settings every client', () => {
  const viewing = makeRights({ areas: { settings: 'view' } });
  assert.deepEqual(
    [
      shownTo(OWNERS_RIGHTS, makeEmail('nadia')),
      shownTo(OWNERS_RIGHTS, null),
      shownTo(viewing, makeEmail('omar')),
      shownTo(makeRights({ role: 'member' }), makeEmail()),
      shownTo(makeRights({ role: 'client' }), makeEmail('priya')),
      shownTo(makeRights({ role: 'member' }), null),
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

test('every client is shown by the right to change the settings alone, and by no right to see them', () => {
  const ground = { projects: [], people: [] };
  const shown = (['change', 'see'] as const).map((act) =>
    shownTo(rightsBy({ id: 'R-1', name: 'Own', can: { settings: { do: [act], whose: 'all' } } }, ground), makeEmail()),
  );
  assert.deepEqual(shown, [['of-dana', 'of-omar', 'of-nobody'], ['of-dana']]);
});
