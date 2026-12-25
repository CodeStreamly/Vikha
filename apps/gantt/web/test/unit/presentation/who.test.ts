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
import { makePress } from '../../signingIn.ts';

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
}

/** The copy's start with this query, each address it is rewritten to written to `rewritten`. */
function makeAddress(rewritten: string[], search = ''): Pick<Parameters<typeof mountWho>[0], 'location' | 'history'> {
  return {
    location: { pathname: '/', search, hash: '', assign: () => undefined },
    history: { replaceState: (_state, unused, url) => rewritten.push(`${unused}${url}`) },
  };
}

/**
 * The first visit mounted, entering answered with `reason` (null: entered), the copy offering `offered` besides and
 * keeping `kept.names` entered before.
 */
function makeVisit(reason: string | null, offered: readonly string[] = [], kept: Kept = {}): Visit {
  const { names = [], look, search } = kept;
  const visit: Visit = { seen: makeSeen<SignInProps>(), entered: [], onward: [], rewritten: [] };
  const { seen, entered, onward, rewritten } = visit;
  const window = mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, look === undefined ? {} : { look });
  mountWho(
    { ...window, ...makeAddress(rewritten, search) },
    {
      enter: (name) => {
        entered.push(name);
        return Promise.resolve(reason);
      },
      entered: () => onward.push('chart'),
      ways: offered,
      names,
      isEmpty: false,
      refusal: null,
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
        enter: () => Promise.resolve(null),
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

/** Every answer already given has been taken: the callbacks queued before now have run. */
function settled(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

/** The props SignIn was drawn with the last time. */
function lastProps(visit: Visit): SignInProps | undefined {
  return visit.seen.props.at(-1);
}

void test('#379 AC1: the copy names are listed, each signed out until picked, under no account of its own, and no field', () => {
  const props = lastProps(makeListVisit());
  assert.deepEqual(
    [props?.workspaces, props?.ways, typeof props?.onNew],
    [
      [
        { id: 'Dana Reyes', name: 'Dana Reyes', logo: null, email: null, expired: true },
        { id: 'Omar', name: 'Omar', logo: null, email: null, expired: true },
      ],
      undefined,
      'function',
    ],
  );
});

void test('#379 AC1: with no name entered yet, the page asks for the first one in a field, no list', () => {
  const props = lastProps(makeVisit(null, [], { names: [] }));
  assert.deepEqual([props?.workspaces, idsOf(makeVisit(null))], [undefined, ['name']]);
});

void test('#379 AC1: picking a name from the list enters under it and goes on to the chart', async () => {
  const visit = makeListVisit();
  void lastProps(visit)?.onPick?.('Omar', makePress());
  await settled();
  assert.deepEqual([visit.entered, visit.onward], [['Omar'], ['chart']]);
});

void test('#379 AC1: «Another name» shows the field, Google beside it, and entering a new name goes on', async () => {
  const visit = makeListVisit();
  const listed = lastProps(visit)?.workspaces?.length;
  lastProps(visit)?.onNew?.();
  const ways = idsOf(visit);
  await wayOf(visit, 'name')?.onEnter({ name: 'Nadia' });
  assert.deepEqual(
    [listed, ways, lastProps(visit)?.workspaces, visit.entered],
    [2, ['name', 'google'], undefined, ['Nadia']],
  );
});

void test("#379 AC1: a name picked and refused shows the server's reason over the field, and the page stays", async () => {
  const visit = makeListVisit('Too long');
  void lastProps(visit)?.onPick?.('Omar', makePress());
  await settled();
  assert.deepEqual([lastProps(visit)?.error, lastProps(visit)?.workspaces, visit.onward], ['Too long', undefined, []]);
});

void test('#379 AC1: the list keeps the language switch, and a language chosen draws the list again in it', () => {
  const visit = makeListVisit();
  lastProps(visit)?.onLang?.('en');
  assert.deepEqual([visit.seen.saved, lastProps(visit)?.lang, lastProps(visit)?.workspaces?.length], [['en'], 'en', 2]);
});

/** The address's query of a sign-in with Google the person cancelled. */
const CANCELLED = '?signIn=The%20person%20cancelled';

void test('a sign-in that came back refused shows its reason over the field and leaves the address clean', () => {
  const visit = makeVisit(null, ['google'], { search: CANCELLED });
  assert.deepEqual(
    [lastProps(visit)?.error, idsOf(visit), visit.rewritten],
    ['The person cancelled', ['name', 'google'], ['/']],
  );
});

void test('with names kept, a refused sign-in shows its reason over the field too, since the list shows none', () => {
  const visit = makeVisit(null, ['google'], { names: ['Omar'], search: CANCELLED });
  assert.deepEqual(
    [visit.seen.props.length, lastProps(visit)?.error, lastProps(visit)?.workspaces, idsOf(visit), visit.rewritten],
    [1, 'The person cancelled', undefined, ['name', 'google'], ['/']],
  );
});

void test('a visit that no sign-in came back to shows no reason and leaves the address as it is', () => {
  const visit = makeVisit(null, ['google'], { search: '?lang=en' });
  assert.deepEqual([lastProps(visit)?.error, visit.rewritten], [undefined, []]);
});
