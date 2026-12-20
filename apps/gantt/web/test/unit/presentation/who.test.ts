// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit to a copy on its own machine: the design system's SignIn with the name way, and Google beside it when
 * the copy offers it, in the viewer's language and theme; entering goes on, a refusal is SignIn's to show.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps, SignInWay } from '../../../../design-system/index.d.ts';
import { mountWho } from '../../../src/presentation/who.ts';
import { keptProps, LOOKS, makeSeen, mountedWith, type Look, type Seen } from '../../mounting.ts';

/** What the first visit did: SignIn's props, the names it entered under, and where it went on to. */
interface Visit {
  readonly seen: Seen<SignInProps>;
  readonly entered: string[];
  readonly onward: string[];
}

/** The first visit mounted, entering answered with `reason` (null: entered), the copy offering `offered` besides. */
function makeVisit(reason: string | null, offered: readonly string[] = [], look?: Look): Visit {
  const [seen, entered, onward]: [Seen<SignInProps>, string[], string[]] = [makeSeen<SignInProps>(), [], []];
  const window = mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, look === undefined ? {} : { look });
  mountWho(window, {
    enter: (name) => {
      entered.push(name);
      return Promise.resolve(reason);
    },
    entered: () => onward.push('chart'),
    ways: offered,
    start: (way) => onward.push(way),
  });
  return { seen, entered, onward };
}

/** The ways SignIn was given, by id. */
function idsOf(visit: Visit): string[] {
  return (visit.seen.props[0]?.ways ?? []).map((way) => way.id);
}

/** The way of this id SignIn was given. */
function wayOf<I extends SignInWay['id']>(visit: Visit, id: I): Extract<SignInWay, { id: I }> | undefined {
  const ways = visit.seen.props[0]?.ways ?? [];
  return ways.find((way): way is Extract<SignInWay, { id: I }> => way.id === id);
}

void test('AC1: the first visit is SignIn with the name way alone when the copy offers nothing else', () => {
  const visit = makeVisit(null, ['email']);
  assert.deepEqual([visit.seen.props.length, idsOf(visit), visit.seen.rendered.length], [1, ['name'], 1]);
});

void test('AC1: with Google set up, the name comes first and Google beside it, which starts signing in there', async () => {
  const visit = makeVisit(null, ['google']);
  await wayOf(visit, 'google')?.onStart();
  assert.deepEqual([idsOf(visit), visit.onward, visit.entered], [['name', 'google'], ['google'], []]);
});

void test('AC2: entering calls the entry with the name typed and goes on to the chart', async () => {
  const visit = makeVisit(null);
  await wayOf(visit, 'name')?.onEnter({ name: 'Ola Berg' });
  assert.deepEqual([visit.entered, visit.onward], [['Ola Berg'], ['chart']]);
});

void test("AC3: a refusal rejects with the server's reason, which SignIn shows, and the page does not go on", async () => {
  const visit = makeVisit('Too long');
  await assert.rejects(Promise.resolve(wayOf(visit, 'name')?.onEnter({ name: 'Ola' })), /^Error: Too long$/u);
  assert.deepEqual(visit.onward, []);
});

void test('AC4: nothing draws a close: SignIn is given its ways and the language, no window around it', () => {
  const visit = makeVisit(null);
  assert.deepEqual(
    [Object.keys(visit.seen.props[0] ?? {}), visit.seen.provided.length],
    [['ways', 'lang', 'onLang'], 1],
  );
});

void test("#332 AC1: SignIn is given the viewer's language for the switch at the top of the page", () => {
  const visit = makeVisit(null, [], LOOKS[0]?.[0]);
  assert.equal(visit.seen.props[0]?.lang, 'en');
});

void test('#332 AC5: a language chosen is kept in this browser and the page is drawn in it at once', () => {
  const visit = makeVisit(null);
  visit.seen.props[0]?.onLang?.('uk');
  assert.deepEqual(
    [visit.seen.saved, visit.seen.rendered.length, visit.seen.props[1]?.lang, visit.seen.attributes[2]],
    [['uk'], 2, 'uk', 'lang=uk'],
  );
});

for (const [look, theme] of LOOKS) {
  void test(`the screen speaks ${look.lang} in the ${theme} theme when the viewer's settings say ${look.theme}`, () => {
    const visit = makeVisit(null, [], look);
    assert.deepEqual(
      [visit.seen.attributes, Reflect.get(visit.seen.provided[0] ?? {}, 'value'), idsOf(visit)],
      [[`lang=${look.lang}`, `data-theme=${theme}`], { lang: look.lang }, ['name']],
    );
  });
}

void test('a page without #root is refused', () => {
  const seen = makeSeen<SignInProps>();
  const window = mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, { hasRoot: false });
  assert.throws(() => {
    mountWho(window, {
      enter: () => Promise.resolve(null),
      entered: () => undefined,
      ways: [],
      start: () => undefined,
    });
  }, /The page has no #root/u);
});
