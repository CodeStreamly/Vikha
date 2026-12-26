// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit to a copy on its own machine: the design system's SignIn with the name way, and Google beside it when
 * the copy offers it, in the viewer's language and theme; entering goes on, a refusal is SignIn's to show, and the
 * reason a sign-in came back with is shown once and taken out of the address.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps, SignInWay } from '../../../../design-system/index.d.ts';
import { mountWho } from '../../../src/presentation/who.ts';
import { keptProps, LOOKS, makeSeen, mountedWith, type Look, type Seen } from '../../mounting.ts';
import { makePress, makeTakenBack } from '../../signingIn.ts';

/** What the first visit did: SignIn's props, the names it entered under, where it went on to, the addresses rewritten. */
interface Visit {
  readonly seen: Seen<SignInProps>;
  readonly entered: string[];
  readonly onward: string[];
  readonly rewritten: string[];
}

/** The copy's names entered before, the viewer's look when it is not the default, and the address's query if any. */
interface Kept {
  readonly names?: readonly string[];
  readonly look?: Look | undefined;
  readonly search?: string;
  readonly signedOut?: string;
}

/** The copy's start with this query, each address it is rewritten to written to `rewritten`. */
function makeAddress(rewritten: string[], search = ''): Pick<Parameters<typeof mountWho>[0], 'location' | 'history'> {
  return {
    location: { pathname: '/', search, hash: '', assign: () => undefined },
    history: { replaceState: (_state, unused, url) => rewritten.push(`${unused}${url}`) },
  };
}

/**
 * The first visit mounted, entering refused with `reason` (null: entered), the copy offering `offered` besides and
 * keeping `kept.names` entered before.
 */
function makeVisit(reason: string | null, offered: readonly string[] = [], kept: Kept = {}): Visit {
  const { names = [], look, search, signedOut } = kept;
  const visit: Visit = { seen: makeSeen<SignInProps>(), entered: [], onward: [], rewritten: [] };
  const { seen, entered, onward, rewritten } = visit;
  const window = mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, look === undefined ? {} : { look });
  mountWho(
    { ...window, ...makeAddress(rewritten, search) },
    {
      enter: (name) => {
        entered.push(name);
        return reason === null ? Promise.resolve() : Promise.reject(new Error(reason));
      },
      entered: () => onward.push('chart'),
      ways: offered,
      names,
      isEmpty: false,
      refusal: null,
      ...(signedOut !== undefined && { signedOut }),
      start: (way) => onward.push(way),
    },
  );
  return visit;
}

/** The ways SignIn was last given, by id. */
function idsOf(visit: Visit): string[] {
  return (visit.seen.props.at(-1)?.ways ?? []).map((way) => way.id);
}

/** The way of this id SignIn was last given. */
function wayOf<I extends SignInWay['id']>(visit: Visit, id: I): Extract<SignInWay, { id: I }> | undefined {
  const ways = visit.seen.props.at(-1)?.ways ?? [];
  return ways.find((way): way is Extract<SignInWay, { id: I }> => way.id === id);
}

void test('AC1: the first visit is SignIn with the name way alone when the copy offers nothing else', () => {
  const visit = makeVisit(null, ['email']);
  assert.deepEqual([visit.seen.props.length, idsOf(visit), visit.seen.rendered.length], [1, ['name'], 1]);
});

void test('AC1: with Google set up, the name comes first and Google beside it, which starts signing in there', async () => {
  const visit = makeVisit(null, ['google']);
  await wayOf(visit, 'google')?.onStart(makePress());
  assert.deepEqual([idsOf(visit), visit.onward, visit.entered], [['name', 'google'], ['google'], []]);
});

void test('AC2: entering calls the entry with the name typed and goes on to the chart', async () => {
  const visit = makeVisit(null);
  await wayOf(visit, 'name')?.onEnter({ name: 'Ola Berg' }, makePress());
  assert.deepEqual([visit.entered, visit.onward], [['Ola Berg'], ['chart']]);
});

void test("AC3: a refusal rejects with the server's reason, which SignIn shows, and the page does not go on", async () => {
  const visit = makeVisit('Too long');
  await assert.rejects(
    Promise.resolve(wayOf(visit, 'name')?.onEnter({ name: 'Ola' }, makePress())),
    /^Error: Too long$/u,
  );
  assert.deepEqual(visit.onward, []);
});

void test('#645: an entry the person took back by pressing again does not move the page', async () => {
  const visit = makeVisit(null);
  await wayOf(visit, 'name')?.onEnter({ name: 'Ola' }, makeTakenBack());
  assert.deepEqual([visit.entered, visit.onward], [['Ola'], []]);
});

void test('#735: who has just signed out here is said beside the names', () => {
  assert.equal(makeVisit(null, [], { names: ['Omar'], signedOut: 'Acme' }).seen.props[0]?.signedOut, 'Acme');
});

void test('AC4: nothing draws a close: SignIn is given its ways and the language, no window around it', () => {
  const visit = makeVisit(null);
  assert.deepEqual(
    [Object.keys(visit.seen.props[0] ?? {}), visit.seen.provided.length],
    [['ways', 'lang', 'onLang'], 1],
  );
});

void test("#332 AC1: SignIn is given the viewer's language for the switch at the top of the page", () => {
  const visit = makeVisit(null, [], { look: LOOKS[0]?.[0] });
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
    const visit = makeVisit(null, [], { look });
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
    mountWho(
      { ...window, ...makeAddress([]) },
      {
        enter: () => Promise.resolve(),
        entered: () => undefined,
        ways: [],
        names: [],
        isEmpty: false,
        refusal: null,
        start: () => undefined,
      },
    );
  }, /The page has no #root/u);
});

/** The copy's names Dana Reyes and Omar, entered before, the visit's entering answered with `reason`. */
function makeListVisit(reason: string | null = null): Visit {
  return makeVisit(reason, ['google'], { names: ['Dana Reyes', 'Omar'] });
}

/** The props SignIn was drawn with the last time. */
function lastProps(visit: Visit): SignInProps | undefined {
  return visit.seen.props.at(-1);
}

void test('#379 AC1: the names entered in the copy are listed as the name way, Google beside them at once', async () => {
  const visit = makeListVisit();
  const names = [
    { id: 'Dana Reyes', name: 'Dana Reyes' },
    { id: 'Omar', name: 'Omar' },
  ];
  await wayOf(visit, 'google')?.onStart(makePress());
  assert.deepEqual([wayOf(visit, 'name')?.names, idsOf(visit), visit.onward], [names, ['name', 'google'], ['google']]);
  assert.equal(lastProps(visit)?.workspaces, undefined);
});

void test('#379 AC1: with no name entered yet the list is empty, so the page asks for the first one in a field', () => {
  assert.deepEqual(wayOf(makeVisit(null), 'name')?.names, []);
});

void test('#379 AC1: a name picked from the list enters under it and goes on to the chart', async () => {
  const visit = makeListVisit();
  await wayOf(visit, 'name')?.onEnter({ id: 'Omar', name: 'Omar' }, makePress());
  assert.deepEqual([visit.entered, visit.onward], [['Omar'], ['chart']]);
});

void test("#379 AC1: a name picked and refused rejects with the server's reason, and the page stays", async () => {
  const visit = makeListVisit('Too long');
  await assert.rejects(
    Promise.resolve(wayOf(visit, 'name')?.onEnter({ id: 'Omar', name: 'Omar' }, makePress())),
    /^Error: Too long$/u,
  );
  assert.deepEqual(visit.onward, []);
});

void test('#379 AC1: the list keeps the language switch, and a language chosen draws the list again in it', () => {
  const visit = makeListVisit();
  lastProps(visit)?.onLang?.('en');
  assert.deepEqual([visit.seen.saved, lastProps(visit)?.lang, wayOf(visit, 'name')?.names?.length], [['en'], 'en', 2]);
});

/** The address's query of a sign-in with Google the person cancelled. */
const CANCELLED = '?signIn=The%20person%20cancelled';

for (const [where, names] of [
  ['the field', []],
  ['the names', ['Omar']],
] as const) {
  void test(`a sign-in that came back refused shows its reason over ${where} and leaves the address clean`, () => {
    const visit = makeVisit(null, ['google'], { names, search: CANCELLED });
    assert.deepEqual(
      [visit.seen.props.length, lastProps(visit)?.error, wayOf(visit, 'name')?.names?.length, visit.rewritten],
      [1, 'The person cancelled', names.length, ['/']],
    );
  });
}

void test('a visit that no sign-in came back to shows no reason and leaves the address as it is', () => {
  const visit = makeVisit(null, ['google'], { search: '?lang=en' });
  assert.deepEqual([lastProps(visit)?.error, visit.rewritten], [undefined, []]);
});
