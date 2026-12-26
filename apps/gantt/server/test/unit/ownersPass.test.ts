// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pass of the copy's sign-in a workspace keeps of its own owner: when it still says that they get in, and when it is
 * the one kept already.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isSamePass, passOf, passStanding } from '../../src/domain/ownersPass.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient } from '../ownSignIn.ts';
import { AT, makeOwnersPass, makePassing } from '../signInClients.ts';

test('a pass is of the client in use, by the account that passed, its address and company in lower case', () => {
  const account = makePassing({ email: makeEmail().toUpperCase(), domain: 'Acme.Example' });
  assert.deepEqual(passOf(account, makeCopyClient()), makeOwnersPass());
  assert.equal(passOf(makePassing({ domain: null }), makeCopyClient()).domain, null);
});

test('a pass is of the moment the client says it was passed, else of the one it was set', () => {
  const set = { by: 'Dana', at: '2027-01-14T08:00:00Z' };
  const [tested, untested] = [makeCopyClient({ set }), makeCopyClient({ set, tested: null })];
  assert.deepEqual([passOf(makePassing(), tested).at, passOf(makePassing(), untested).at], [AT, set.at]);
});

test('a pass stands while its client is in use and lets the account in', () => {
  const [acmes, anyones] = [makeCopyClient(), makeCopyClient({ audience: { kind: 'anyone' } })];
  const told = { name: 'Dana Reyes', email: makeEmail(), at: AT };
  assert.deepEqual(
    [passStanding(makeOwnersPass(), acmes), passStanding(makeOwnersPass({ domain: null }), anyones)],
    [told, told],
  );
});

test('no pass stands of another client, for the accounts of another company, or where none was kept', () => {
  const client = makeCopyClient();
  assert.deepEqual(
    [makeOwnersPass({ client: 'client-2' }), makeOwnersPass({ domain: 'lumen.example' }), undefined].map((pass) =>
      passStanding(pass, client),
    ),
    [null, null, null],
  );
});

test('the pass kept already is of the same client by the same account, whenever it was', () => {
  const later = makeOwnersPass({ at: '2027-01-16T08:00:00Z' });
  const others = [
    makeOwnersPass({ client: 'client-2' }),
    makeOwnersPass({ email: makeEmail('omar') }),
    makeOwnersPass({ domain: null }),
  ];
  assert.deepEqual(
    [later, ...others, undefined].map((kept) => isSamePass(kept, makeOwnersPass())),
    [true, false, false, false, false],
  );
});
