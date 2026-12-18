// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete page: DecideForm mounted into `#root` for a person who may see it, asking for the name as a
 * danger, its submit, cancel and close handed to the use cases.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountDelete, type DeleteHost } from '../../../src/presentation/workspaceDelete.ts';
import { DELETE_WORDS } from '../../../src/presentation/workspaceDeleteWords.ts';
import { keptProps, LIGHT_RU, makeSeen, mountedWith, type Look, type Seen as MountSeen } from '../../mounting.ts';

/** What the page did: DecideForm's props, and what its use cases were given. */
type Seen = MountSeen<Parameters<DeleteHost['Vikha']['DecideForm']>[0]>;

/** A window in the viewer's look, with `#root` when `hasRoot`, DecideForm's props written to `seen`. */
function makeWindow(seen: Seen, hasRoot = true, look: Look = LIGHT_RU): DeleteHost {
  return mountedWith(seen, { DecideForm: keptProps('DecideForm', seen.props) }, { look, hasRoot });
}

/** The page's dependencies over `window`, the person let in when `isLetIn`, every call written to `seen`. */
function makeDeps(window: DeleteHost, seen: Seen, isLetIn = true): Parameters<typeof mountDelete>[0] {
  return {
    window,
    open: () => {
      seen.asked.push('open');
      return Promise.resolve(isLetIn);
    },
    remove: (name) => {
      seen.asked.push(`remove ${name}`);
      return Promise.resolve();
    },
    leave: () => {
      seen.asked.push('leave');
    },
  };
}

void test('a person let in gets the page drawn once, a form asking for the name, as a danger that cannot be undone', async () => {
  const seen: Seen = makeSeen();
  await mountDelete(makeDeps(makeWindow(seen, true, { lang: 'en', theme: 'light', isSystemDark: false }), seen));
  const shown = seen.props[0];
  assert.deepEqual(
    [
      seen.asked,
      seen.rendered.length,
      shown?.title,
      shown?.lead,
      shown?.label,
      shown?.required,
      shown?.submitLabel,
      shown?.danger,
    ],
    [
      ['open'],
      1,
      'Delete the workspace for good',
      'Its plan, money, people, settings and connections are deleted, and nothing can bring them back. You are ' +
        'signed out after; the next person to sign in gets a demo workspace.',
      "The workspace's name",
      true,
      'Delete for good',
      true,
    ],
  );
});

/** The words each language shows, written out: title, lead, label and button. */
const WORDS: Record<'en' | 'ru' | 'uk', readonly [string, string, string, string]> = {
  en: [
    'Delete the workspace for good',
    'Its plan, money, people, settings and connections are deleted, and nothing can bring them back. You are signed out after; the next person to sign in gets a demo workspace.',
    "The workspace's name",
    'Delete for good',
  ],
  ru: [
    '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u043e \u043d\u0430\u0432\u0441\u0435\u0433\u0434\u0430',
    '\u0415\u0433\u043e \u043f\u043b\u0430\u043d, \u0434\u0435\u043d\u044c\u0433\u0438, \u043b\u044e\u0434\u0438, \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438 \u0438 \u043f\u043e\u0434\u043a\u043b\u044e\u0447\u0435\u043d\u0438\u044f \u0431\u0443\u0434\u0443\u0442 \u0443\u0434\u0430\u043b\u0435\u043d\u044b, \u0438 \u0432\u0435\u0440\u043d\u0443\u0442\u044c \u0438\u0445 \u0431\u0443\u0434\u0435\u0442 \u043d\u0435\u043b\u044c\u0437\u044f. \u041f\u043e\u0441\u043b\u0435 \u044d\u0442\u043e\u0433\u043e \u0432\u044b \u0432\u044b\u0439\u0434\u0435\u0442\u0435; \u0441\u043b\u0435\u0434\u0443\u044e\u0449\u0438\u0439, \u043a\u0442\u043e \u0432\u043e\u0439\u0434\u0451\u0442, \u043f\u043e\u043b\u0443\u0447\u0438\u0442 \u0434\u0435\u043c\u043e-\u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u043e.',
    '\u041d\u0430\u0437\u0432\u0430\u043d\u0438\u0435 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0430',
    '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u043d\u0430\u0432\u0441\u0435\u0433\u0434\u0430',
  ],
  uk: [
    '\u0412\u0438\u0434\u0430\u043b\u0438\u0442\u0438 \u043f\u0440\u043e\u0441\u0442\u0456\u0440 \u043d\u0430\u0437\u0430\u0432\u0436\u0434\u0438',
    '\u0419\u043e\u0433\u043e \u043f\u043b\u0430\u043d, \u0433\u0440\u043e\u0448\u0456, \u043b\u044e\u0434\u0438, \u043d\u0430\u043b\u0430\u0448\u0442\u0443\u0432\u0430\u043d\u043d\u044f \u0439 \u043f\u0456\u0434\u043a\u043b\u044e\u0447\u0435\u043d\u043d\u044f \u0431\u0443\u0434\u0435 \u0432\u0438\u0434\u0430\u043b\u0435\u043d\u043e, \u0456 \u043f\u043e\u0432\u0435\u0440\u043d\u0443\u0442\u0438 \u0457\u0445 \u043d\u0435 \u0432\u0434\u0430\u0441\u0442\u044c\u0441\u044f. \u041f\u0456\u0441\u043b\u044f \u0446\u044c\u043e\u0433\u043e \u0432\u0438 \u0432\u0438\u0439\u0434\u0435\u0442\u0435; \u043d\u0430\u0441\u0442\u0443\u043f\u043d\u0438\u0439, \u0445\u0442\u043e \u0443\u0432\u0456\u0439\u0434\u0435, \u043e\u0442\u0440\u0438\u043c\u0430\u0454 \u0434\u0435\u043c\u043e-\u043f\u0440\u043e\u0441\u0442\u0456\u0440.',
    '\u041d\u0430\u0437\u0432\u0430 \u043f\u0440\u043e\u0441\u0442\u043e\u0440\u0443',
    '\u0412\u0438\u0434\u0430\u043b\u0438\u0442\u0438 \u043d\u0430\u0437\u0430\u0432\u0436\u0434\u0438',
  ],
};

/** Each language with a theme the page is drawn in, and the theme that comes out. */
const LOOKS: readonly [Look, string][] = [
  [{ lang: 'en', theme: 'dark', isSystemDark: false }, 'dark'],
  [{ lang: 'ru', theme: 'system', isSystemDark: true }, 'dark'],
  [{ lang: 'uk', theme: 'system', isSystemDark: false }, 'light'],
  [{ lang: 'en', theme: 'light', isSystemDark: true }, 'light'],
];

for (const [look, theme] of LOOKS) {
  void test(`the page speaks ${look.lang} in the ${theme} theme when the viewer's settings say ${look.theme}`, async () => {
    const seen: Seen = makeSeen();
    await mountDelete(makeDeps(makeWindow(seen, true, look), seen));
    const shown = seen.props[0];
    assert.deepEqual(
      [seen.attributes, seen.provided.map((props) => ('value' in props ? props.value : null))],
      [[`lang=${look.lang}`, `data-theme=${theme}`], [{ lang: look.lang }]],
    );
    assert.deepEqual([shown?.title, shown?.lead, shown?.label, shown?.submitLabel], WORDS[look.lang]);
  });
}

void test('every language has every word, and only English is written in Latin letters', () => {
  const noLatin = /^[^a-z]*$/u;
  const langs = ['en', 'ru', 'uk'] as const;
  const looked = langs.map((lang) => {
    const { title, lead, label, submit } = DELETE_WORDS[lang];
    const all = [title, lead, label, submit];
    return [lang, all.every((word) => word.length > 0 && noLatin.test(word) === (lang !== 'en'))];
  });
  assert.deepEqual(looked, [
    ['en', true],
    ['ru', true],
    ['uk', true],
  ]);
});

void test('submit hands the name typed on, and cancel and close both leave', async () => {
  const seen: Seen = makeSeen();
  await mountDelete(makeDeps(makeWindow(seen), seen));
  await seen.props[0]?.onSubmit('Acme');
  seen.props[0]?.onCancel();
  seen.props[0]?.onClose();
  assert.deepEqual(seen.asked, ['open', 'remove Acme', 'leave', 'leave']);
});

void test('a person not let in gets no form', async () => {
  const seen: Seen = makeSeen();
  await mountDelete(makeDeps(makeWindow(seen), seen, false));
  assert.deepEqual([seen.asked, seen.props], [['open'], []]);
});

void test('a page with no #root is refused before anyone is asked', async () => {
  const seen: Seen = makeSeen();
  await assert.rejects(mountDelete(makeDeps(makeWindow(seen, false), seen)), /The page has no #root/u);
  assert.deepEqual(seen.asked, []);
});

for (const context of [null, {}, 'Provider']) {
  void test(`a design system whose language context is ${JSON.stringify(context)} is refused, nothing drawn`, async () => {
    const seen: Seen = makeSeen();
    const window = makeWindow(seen);
    const bare: DeleteHost = { ...window, Vikha: { ...window.Vikha, GanttI18nContext: context } };
    await assert.rejects(mountDelete(makeDeps(bare, seen)), /The design system has no GanttI18nContext/u);
    assert.deepEqual(seen.rendered, []);
  });
}
