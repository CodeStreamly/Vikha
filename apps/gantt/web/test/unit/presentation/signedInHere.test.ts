// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The person who entered, put together: their place, their match, their workspaces and their way out. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import { matchProps } from '../../../src/presentation/match.ts';
import { signedInHere } from '../../../src/presentation/signedInHere.ts';
import { reporter } from '../../fixtures.ts';
import {
  fakeWorkspaceSource,
  makeMatchOffer,
  makePress,
  makeSignedInPerson,
  makeWorkspaceRow,
} from '../../signingIn.ts';

/** The page of someone signed in with one workspace, each act of it written to `steps`. */
function makePage() {
  const steps: string[] = [];
  const step = (name: string) => (): void => void steps.push(name);
  const { source } = fakeWorkspaceSource();
  const session = { person: makeSignedInPerson({ name: 'Dana' }), ways: ['google'], names: [] };
  const signOut = (): Promise<void> => {
    steps.push('sign out');
    return Promise.resolve();
  };
  const sessions = { read: () => Promise.resolve({ ...session, person: null }), signOut };
  const rows = [makeWorkspaceRow()];
  const workspaces = new EnteredWorkspaces(source, rows);
  const switching = { source, reporter: reporter(), reload: step('reload'), go: step('go') };
  const wiring = {
    place: 'vikha.local',
    keepMatch: () => Promise.resolve(),
    leaving: { sessions, reporter: reporter(), go: step('go'), toSignIn: step('sign in') },
    switcher: { switching, add: step('add'), start: step('start'), redraw: step('redraw') },
  };
  return { session, entered: { offer: makeMatchOffer(), workspaces, refusal: 'No' }, wiring, rows, steps };
}

void test('the person who entered is put together from what was read of them, their way out with them', async () => {
  const { session, entered, wiring, rows, steps } = makePage();
  const here = signedInHere(session, entered, wiring);
  await here?.onSignOut(makePress());
  assert.deepEqual(
    [here?.name, here?.place, here?.refusal, here?.tracker, here?.switcher.rows],
    ['Dana', 'vikha.local', 'No', matchProps(entered.offer, wiring.keepMatch), rows],
  );
  assert.deepEqual(steps, ['sign out', 'sign in']);
});

void test('where nobody entered there is nobody to show', () => {
  const { session, entered, wiring } = makePage();
  assert.equal(signedInHere({ ...session, person: null }, entered, wiring), null);
});
