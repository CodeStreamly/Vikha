// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Test sign-in» of the copy's own Google client (#430): the browser leaves for the very client the page shows, and stays
 * with the reason when what the server keeps is another by then, is not to be tried or is not this person's.
 *
 * @remarks
 * A test that leaves never ends, as the page does not: each test here has a time limit, so one that should have been
 * refused and left instead fails. What the act does at the server is `server/test/interface/signInTrial*.test.ts`'s.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CopySignIn } from '@vikha/domain';
import { SignInRefusedError } from '../../../src/application/copySignIn.ts';
import { AT, makeCopySignIn, makeFailedBeside, makeInUse, makeSaved } from '../../copySignIn.ts';
import { handed, opened } from '../../signInOpened.ts';

/** How long a test waits for an act that is to be refused. */
const LIMIT = { timeout: 5000 };

/** The test run on a page that showed `shown`, the server keeping `kept` by then: what it says, and the page after it. */
async function testedOver(shown: CopySignIn, kept: CopySignIn | null) {
  const page = await opened(shown);
  page.server.kept = kept;
  const refusal: unknown = await handed(page)
    .onTest()
    .catch((error: unknown) => error);
  return { ...page, said: refusal instanceof SignInRefusedError ? refusal.kind : refusal };
}

void test('AC4, AC5: the test leaves for Google with the client shown, to end on this part of the settings, and stays open', async () => {
  const page = await opened(makeInUse());
  let isOver = false;
  void handed(page)
    .onTest()
    .finally(() => {
      isOver = true;
    });
  await new Promise(setImmediate);
  const ends = 'page=%2F%23%2Fportfolio%3Fsetup%3Dworkspace%3Asso';
  assert.deepEqual(
    [page.steps, isOver, page.server.calls],
    [[`go /auth/trial?${ends}&client=client-1&set=2027-01-15T08%3A00%3A00Z`], false, ['read', 'read']],
  );
});

void test(
  'AC4: a test of another client than the server keeps by then is refused, and the page shows that one',
  LIMIT,
  async () => {
    const later = '2027-01-15T08:05:00Z';
    const pairs: readonly (readonly [CopySignIn, CopySignIn])[] = [
      [makeInUse(), makeSaved({ inUse: makeInUse().inUse })],
      [makeSaved(), makeSaved({ setAt: later })],
      [makeSaved(), makeSaved({ clientId: 'client-3' })],
      [makeSaved(), makeFailedBeside({ inUse: null, tested: null })],
      [makeSaved(), makeCopySignIn()],
    ];
    const pages = await Promise.all(pairs.map(([shown, kept]) => testedOver(shown, kept)));
    assert.deepEqual(
      pages.map((page) => [page.said, page.steps, handed(page).state, handed(page).set?.at]),
      [
        ['changed', ['redraw'], 'saved', AT],
        ['changed', ['redraw'], 'saved', later],
        ['changed', ['redraw'], 'saved', AT],
        ['changed', ['redraw'], 'failed', AT],
        ['changed', ['redraw'], 'none', undefined],
      ],
    );
    assert.deepEqual(
      pages.flatMap(({ reports }) => reports),
      [],
    );
  },
);

void test('AC4: a test with nothing to try does not leave the page, and says so', LIMIT, async () => {
  const [none, closed] = [makeCopySignIn(), makeInUse({ state: 'unreadable' })];
  const pages = [await testedOver(none, none), await testedOver(closed, closed)];
  assert.deepEqual(
    pages.map(({ said, steps }) => [said, steps.filter((step) => step !== 'redraw')]),
    [
      ['nothingToTest', []],
      ['nothingToTest', []],
    ],
  );
});

void test(
  'AC1: a test no longer this person’s to run says so where they are, with the client still shown',
  LIMIT,
  async () => {
    const page = await testedOver(makeSaved(), null);
    assert.deepEqual(
      [page.said, page.steps.filter((step) => step !== 'redraw'), handed(page).state, page.reports],
      ['notAllowed', [], 'saved', []],
    );
  },
);

void test('AC4: a test whose sign-in could not be read is reported and does not leave the page', LIMIT, async () => {
  const page = await opened(makeSaved());
  page.server.refusal = new Error('HTTP 502');
  await assert.rejects(handed(page).onTest(), /HTTP 502/u);
  assert.deepEqual(
    [page.steps.filter((step) => step !== 'redraw'), page.reports],
    [[], [['HTTP 502', { action: 'read the sign-in of the copy' }]]],
  );
});
