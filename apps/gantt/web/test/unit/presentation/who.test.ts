// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit to a copy on its own machine: its states (the name typed, a refusal, busy), Google beside the name
 * when offered, and the screen mounted from the design system's parts, entering then going on or showing why not.
 *
 * @remarks
 * The window's React records each element as its component, props and children, so a test finds a part by the
 * component it is.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactElement, ReactNode } from 'react';
import { FIRST_STATE, mountWho, whoParts, type WhoHost, type WhoState } from '../../../src/presentation/who.ts';
import { WHO_WORDS } from '../../../src/presentation/pageWords.ts';
import { LIGHT_RU, LOOKS, type Look } from '../../mounting.ts';

/** The first visit's words in each language, written out: title, label, refusal and button. */
const WORDS = {
  en: ['Who is entering', 'Your name', 'Not entered', 'Enter'],
  ru: [
    '\u041a\u0442\u043e \u0432\u0445\u043e\u0434\u0438\u0442',
    '\u0412\u0430\u0448\u0435 \u0438\u043c\u044f',
    '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0432\u043e\u0439\u0442\u0438',
    '\u0412\u043e\u0439\u0442\u0438',
  ],
  uk: [
    '\u0425\u0442\u043e \u0432\u0445\u043e\u0434\u0438\u0442\u044c',
    '\u0412\u0430\u0448\u0435 \u0456\u043c\u2019\u044f',
    '\u041d\u0435 \u0432\u0434\u0430\u043b\u043e\u0441\u044f \u0443\u0432\u0456\u0439\u0442\u0438',
    '\u0423\u0432\u0456\u0439\u0442\u0438',
  ],
} as const;

/** An element as the fake React records it. */
interface Drawn {
  readonly type: unknown;
  readonly props: Record<string, unknown>;
  readonly children: readonly ReactNode[];
}

/** The props of every element of a component found in what was drawn last, depth first. */
function propsOf(element: unknown, type: unknown): Record<string, unknown>[] {
  const drawn = isElement(element) ? element.props : element;
  if (!isDrawn(drawn)) return [];
  const own = drawn.type === type ? [drawn.props] : [];
  const inner = [...drawn.children, drawn.props['children'], drawn.props['foot']];
  return [...own, ...inner.flatMap((child) => propsOf(child, type))];
}

/** Whether a value is an element as the fake React returns it, the record in its props. */
function isElement(value: unknown): value is { readonly props: unknown } {
  return (
    typeof value === 'object' && value !== null && 'type' in value && value.type === 'recorded' && 'props' in value
  );
}

/** Whether a value is an element the fake React recorded. */
function isDrawn(value: unknown): value is Drawn {
  return typeof value === 'object' && value !== null && 'type' in value && 'children' in value;
}

/** A window whose React records elements, its root keeping what was drawn and its attributes, `#root` when `hasRoot`. */
function makeWhoWindow(
  drawn: unknown[],
  { hasRoot = true, look = LIGHT_RU, attributes = [] }: { hasRoot?: boolean; look?: Look; attributes?: string[] } = {},
): WhoHost {
  const record = (type: unknown, props: object | null, ...children: ReactNode[]): ReactElement => {
    const element: Drawn = { type, props: { ...props }, children };
    return { type: 'recorded', props: element, key: null };
  };
  const part = (name: string) => (): ReactElement => ({ type: name, props: {}, key: null });
  return {
    document: {
      getElementById: (id) => (hasRoot && id === 'root' ? { id } : null),
      documentElement: { setAttribute: (name, value) => attributes.push(`${name}=${value}`) },
    },
    matchMedia: (query) => ({ matches: query === '(prefers-color-scheme: dark)' && look.isSystemDark }),
    ReactDOM: { createRoot: () => ({ render: (element) => drawn.push(element.props) }) },
    React: {
      createElement: record,
      Fragment: Object.assign((): ReactNode => null, { $$typeof: Symbol.for('react.fragment') }),
    },
    Vikha: {
      GanttSettings: { load: () => ({ lang: look.lang, theme: look.theme }) },
      GanttI18n: { make: (lang) => ({ lang }) },
      GanttI18nContext: { Provider: 'Provider' },
      Dialog: part('Dialog'),
      TextInput: part('TextInput'),
      StateView: part('StateView'),
      GoogleButton: part('GoogleButton'),
      Button: part('Button'),
    },
  };
}

/** What the first visit did: what was drawn, the names it entered under, how often it went on, Google's clicks. */
interface Visit {
  readonly window: WhoHost;
  readonly drawn: unknown[];
  readonly entered: string[];
  readonly onward: string[];
  /** The root element's attributes as set, `name=value`. */
  readonly attributes: string[];
}

/** The first visit mounted, entering answered with `reason` (null: entered), Google offered when `hasGoogle`. */
function makeVisit(reason: string | null = null, hasGoogle = false, look: Look = LIGHT_RU): Visit {
  const [drawn, entered, onward, attributes]: [unknown[], string[], string[], string[]] = [[], [], [], []];
  const window = makeWhoWindow(drawn, { look, attributes });
  mountWho(window, {
    enter: (name) => {
      entered.push(name);
      return Promise.resolve(reason);
    },
    entered: () => onward.push('chart'),
    ways: hasGoogle ? ['google'] : ['email'],
    start: (way) => onward.push(way),
  });
  return { window, drawn, entered, onward, attributes };
}

/** The props of the parts of this kind drawn last. */
function lastOf(seen: Visit, part: keyof WhoHost['Vikha']): Record<string, unknown>[] {
  return propsOf(seen.drawn.at(-1), seen.window.Vikha[part]);
}

/** Call the handler a part's props hold under this name with this value. */
function fire(props: object | undefined, name: string, value?: string): unknown {
  const handler: unknown = props === undefined ? undefined : Reflect.get(props, name);
  return typeof handler === 'function' ? Reflect.apply(handler, undefined, [value]) : 'no handler';
}

/** The parts for this state, with nothing handed on. */
function partsOf(state: WhoState, google: (() => void) | null = null): ReturnType<typeof whoParts> {
  return whoParts(state, { set: () => undefined, submit: () => undefined, google }, WHO_WORDS.en);
}

void test('the first visit starts with no name, no refusal and nothing busy', () => {
  assert.deepEqual(FIRST_STATE, { name: '', error: null, isBusy: false });
});

void test('the name field is blank at first, and a refusal shows its reason while the Button is busy', () => {
  const [first, refused] = [partsOf(FIRST_STATE), partsOf({ name: 'Ola', error: 'Too long', isBusy: true })];
  assert.deepEqual(
    [first.name.label, first.name.value, first.name.kind, first.refusal, first.enter.busy, first.enter.kind],
    ['Your name', '', 'text', null, false, 'primary'],
  );
  assert.deepEqual(
    [refused.name.value, refused.refusal, refused.enter.busy],
    ['Ola', { kind: 'error', title: 'Not entered', body: 'Too long' }, true],
  );
});

void test('typing is handed on and clears the last refusal', () => {
  const changes: Partial<WhoState>[] = [];
  const on = { set: (next: Partial<WhoState>) => changes.push(next), submit: () => undefined, google: null };
  const parts = whoParts(FIRST_STATE, on, WHO_WORDS.en);
  parts.name.onChange('Ola');
  assert.deepEqual(changes, [{ name: 'Ola', error: null }]);
});

void test('Google is drawn beside the name only when the copy offers it', () => {
  const clicks: string[] = [];
  const google = partsOf(FIRST_STATE, () => clicks.push('google')).google;
  fire(google ?? undefined, 'onClick');
  assert.deepEqual([partsOf(FIRST_STATE).google, clicks], [null, ['google']]);
});

void test('the screen is a Dialog with the name field and the Button, drawn once on mount, no Google unless offered', () => {
  const seen = makeVisit();
  assert.deepEqual(
    [
      seen.drawn.length,
      lastOf(seen, 'Dialog')[0]?.['title'],
      lastOf(seen, 'TextInput').length,
      lastOf(seen, 'GoogleButton').length,
      lastOf(seen, 'Button')[0]?.['children'],
    ],
    [1, WORDS.ru[0], 1, 0, WORDS.ru[3]],
  );
});

void test('with Google set up the screen draws its button, and a click starts signing in with it', () => {
  const seen = makeVisit(null, true);
  fire(lastOf(seen, 'GoogleButton')[0], 'onClick');
  assert.deepEqual([lastOf(seen, 'GoogleButton').length, seen.onward, seen.entered], [1, ['google'], []]);
});

void test('entering under the name typed goes on to the chart', async () => {
  const seen = makeVisit();
  fire(lastOf(seen, 'TextInput')[0], 'onChange', 'Ola Berg');
  fire(lastOf(seen, 'Button')[0], 'onClick');
  await Promise.resolve();
  assert.deepEqual([seen.entered, seen.onward], [['Ola Berg'], ['chart']]);
});

void test('a refusal is shown with the name kept, and the page does not go on', async () => {
  const seen = makeVisit('Too long');
  fire(lastOf(seen, 'TextInput')[0], 'onChange', 'Ola');
  fire(lastOf(seen, 'Button')[0], 'onClick');
  await Promise.resolve();
  assert.deepEqual(
    [seen.onward, lastOf(seen, 'StateView')[0]?.['body'], lastOf(seen, 'TextInput')[0]?.['value']],
    [[], 'Too long', 'Ola'],
  );
});

void test('the Button is busy from the click until the answer, and free again after a refusal', async () => {
  const seen = makeVisit('Too long');
  const before = lastOf(seen, 'Button')[0]?.['busy'];
  fire(lastOf(seen, 'Button')[0], 'onClick');
  const whileEntering = lastOf(seen, 'Button')[0]?.['busy'];
  await Promise.resolve();
  assert.deepEqual([before, whileEntering, lastOf(seen, 'Button')[0]?.['busy']], [false, true, false]);
});

for (const [look, theme] of LOOKS) {
  void test(`the screen speaks ${look.lang} in the ${theme} theme when the viewer's settings say ${look.theme}`, async () => {
    const seen = makeVisit('Too long', false, look);
    fire(lastOf(seen, 'Button')[0], 'onClick');
    await Promise.resolve();
    assert.deepEqual(
      [
        seen.attributes.slice(-2),
        lastOf(seen, 'Dialog')[0]?.['title'],
        lastOf(seen, 'TextInput')[0]?.['label'],
        lastOf(seen, 'StateView')[0]?.['title'],
        lastOf(seen, 'Button')[0]?.['children'],
      ],
      [[`lang=${look.lang}`, `data-theme=${theme}`], ...WORDS[look.lang]],
    );
  });
}

void test('a page without #root is refused', () => {
  assert.throws(() => {
    mountWho(makeWhoWindow([], { hasRoot: false }), {
      enter: () => Promise.resolve(null),
      entered: () => undefined,
      ways: [],
      start: () => undefined,
    });
  }, /The page has no #root/u);
});

void test('the Dialog has nothing behind it to close to', () => {
  const seen = makeVisit();
  assert.deepEqual([fire(lastOf(seen, 'Dialog')[0], 'onClose'), seen.drawn.length], [undefined, 1]);
});
