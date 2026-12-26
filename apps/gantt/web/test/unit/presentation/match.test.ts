// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Which of these is you?»: SignIn's step mounted with the offer, its match and skip handed through, and GanttApp's
 * `match` for the person's own menu, or none without an offer.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps } from '../../../../design-system/index.d.ts';
import type { Host } from '../../../src/presentation/host.ts';
import { matchProps, mountMatch } from '../../../src/presentation/match.ts';
import { makeMatchOffer, makePress, makeVikha } from '../../signingIn.ts';

/** A window with `#root` when `hasRoot`, SignIn's props written to `seen`. */
function makeWindow(seen: SignInProps[], hasRoot = true): Host {
  return {
    document: { getElementById: (id) => (hasRoot && id === 'root' ? { id } : null) },
    React: { createElement: (type, props) => type(props) },
    ReactDOM: { createRoot: () => ({ render: () => undefined }) },
    Vikha: makeVikha(seen),
  };
}

void test('the step shows the offer, and its match and skip reach the host', async () => {
  const [seen, heard]: [SignInProps[], string[]] = [[], []];
  mountMatch(makeWindow(seen), makeMatchOffer(), {
    onMatch: (person) => {
      heard.push(`match ${person ?? 'nobody'}`);
      return Promise.resolve();
    },
    onSkip: () => {
      heard.push('skip');
    },
  });
  const step = seen[0]?.match;
  await step?.onMatch('pm-1', makePress());
  step?.onSkip?.();
  assert.deepEqual(
    [step?.tracker, step?.people, step?.current, heard],
    [
      'Trackly',
      [
        { id: 'dev-1', name: 'Dana' },
        { id: 'pm-1', name: 'Pat' },
      ],
      null,
      ['match pm-1', 'skip'],
    ],
  );
});

void test('a page without #root is refused the step', () => {
  const deps = { onMatch: () => Promise.resolve(), onSkip: () => undefined };
  assert.throws(() => {
    mountMatch(makeWindow([], false), makeMatchOffer(), deps);
  }, /The page has no #root/u);
});

void test('GanttApp gets the offer with its keeping for the person’s own menu, and nothing without an offer', async () => {
  const heard: (string | null)[] = [];
  const onMatch = (person: string | null): Promise<void> => {
    heard.push(person);
    return Promise.resolve();
  };
  const shown = matchProps(makeMatchOffer({ current: 'dev-1', asks: false }), onMatch);
  await shown.match?.onMatch(null);
  assert.deepEqual(
    [shown.match?.tracker, shown.match?.current, shown.match?.people.length, heard, matchProps(null, onMatch)],
    ['Trackly', 'dev-1', 2, [null], {}],
  );
});
