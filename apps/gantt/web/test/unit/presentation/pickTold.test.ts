// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the list of a person's workspaces says of a sign-in with another account that let nobody in. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeEmail } from '../../fixtures.ts';
import { makeList, makeUnopened } from '../../picking.ts';
import { CANCELLED, makePress } from '../../signingIn.ts';

void test('the reason another account’s sign-in was refused leaves the address with the list drawn', async () => {
  const { props, steps } = await makeList(makeUnopened(), { search: `?pick=workspace&${CANCELLED}` });
  assert.deepEqual([props?.workspaces?.length, steps], [2, ['rewrite /?pick=workspace']]);
});

/** Why another account's sign-in came to nothing: ran out, an account in no workspace, or what the server has no word for. */
const REFUSALS = [
  { signIn: 'The sign-in expired; start it again', signInWhy: 'expired' },
  { signIn: 'Ask its owner to add you', signInWhy: 'AccessDenied', signInAccount: makeEmail('lena') },
  { signIn: 'The code is not valid' },
];

void test('#469: the list is told why another account’s sign-in came to nothing, beside its workspaces and account', async () => {
  const drawn: unknown[] = [];
  for (const why of REFUSALS) {
    const search = `?pick=workspace&${new URLSearchParams(why).toString()}`;
    const { props } = await makeList(makeUnopened(), { search });
    drawn.push([props?.error, props?.workspaces?.length, props?.account?.name]);
  }
  assert.deepEqual(drawn, [
    [{ kind: 'expired', message: 'The sign-in expired; start it again' }, 2, 'Dana Reyes'],
    [{ kind: 'AccessDenied', message: 'Ask its owner to add you' }, 2, 'Dana Reyes'],
    [{ kind: null, message: 'The code is not valid' }, 2, 'Dana Reyes'],
  ]);
});

void test('#469: with nothing refused the list is told no reason, and a pick after a refusal leads on with none', async () => {
  const [quiet, refused] = [
    await makeList(makeUnopened()),
    await makeList(makeUnopened(), { search: `?pick=workspace&${CANCELLED}` }),
  ];
  await refused.props?.onPick?.('ws-2', makePress());
  assert.deepEqual(
    [quiet.props?.error, refused.steps, refused.seen.props.length],
    [null, ['rewrite /?pick=workspace', 'open ws-2', 'go /'], 1],
  );
});
