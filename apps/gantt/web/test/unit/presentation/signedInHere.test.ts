// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The person who entered, put together: their place, their workspaces and their way out. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import { signedInHere } from '../../../src/presentation/signedInHere.ts';
import { reporter } from '../../fixtures.ts';
import { fakeWorkspaceSource, makePress, makeRefusal, makeSignedInPerson, makeWorkspaceRow } from '../../signingIn.ts';

/** The design system's words for a refused sign-in, said here as the language and the kind they are asked for. */
const WORDS = {
  GanttSettings: { load: () => ({ lang: 'uk', theme: 'light' }) as const, save: () => undefined },
  GanttI18n: { make: (lang: string) => ({ lang }) },
  signInNotice: (language: unknown, { error }: { readonly error?: unknown }) =>
    error === null ? null : JSON.stringify([language, error]),
};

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
    words: WORDS,
    leaving: { sessions, reporter: reporter(), go: step('go'), toSignIn: step('sign in') },
    switcher: { switching, add: step('add'), start: step('start'), redraw: step('redraw') },
  };
  return { session, entered: { workspaces, refusal: makeRefusal() }, wiring, rows, steps };
}

void test('the person who entered is put together from what was read of them, their way out with them', async () => {
  const { session, entered, wiring, rows, steps } = makePage();
  const here = signedInHere(session, entered, wiring);
  await here?.onSignOut(makePress());
  assert.deepEqual([here?.name, here?.place, here?.switcher.rows], ['Dana', 'vikha.local', rows]);
  assert.deepEqual(steps, ['sign out', 'sign in']);
});

void test('#689: why their sign-in was refused is said in the design’s words for it, in the viewer’s language; nothing when none was', () => {
  const { session, entered, wiring } = makePage();
  const [refused, fine] = [entered, { ...entered, refusal: null }].map((one) => signedInHere(session, one, wiring));
  assert.deepEqual(
    [refused?.refusal(), fine?.refusal()],
    ['[{"lang":"uk"},{"kind":"cancelled","message":"The person cancelled"}]', null],
  );
});

void test('a test of the Google set-up that did not begin is said by the server’s sentence, not as a sign-in refused', () => {
  const { session, entered, wiring } = makePage();
  const refusal = { kind: 'trial', message: 'There is no client to try' };
  assert.equal(signedInHere(session, { ...entered, refusal }, wiring)?.refusal(), 'There is no client to try');
});

void test('where nobody entered there is nobody to show', () => {
  const { session, entered, wiring } = makePage();
  assert.equal(signedInHere({ ...session, person: null }, entered, wiring), null);
});
