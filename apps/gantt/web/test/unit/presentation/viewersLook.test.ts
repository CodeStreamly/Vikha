// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's `#root` for one screen after another (#388): one React root is made for it, and drawn into again; and a
 * language chosen on a screen of its own beside the rest of what this browser keeps for the person.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageRoot, renderWithLanguage } from '../../../src/presentation/viewersLook.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makeSeen, mountedWith } from '../../mounting.ts';

void test('a second screen draws into the root the first was given, and makes no other for the same element', () => {
  const [host, element, made] = [mountedWith(makeSeen<object>(), {}), { id: 'root' }, [] as object[]];
  const window = {
    ...host,
    document: { ...host.document, getElementById: () => element },
    ReactDOM: {
      createRoot: (container: object) => {
        made.push(container);
        return { render: () => undefined };
      },
    },
  };
  const [first, second] = [pageRoot(window), pageRoot(window)];
  assert.deepEqual([made, first === second], [[element], true]);
});

void test('#777: a language chosen before entering keeps the theme and the folded parts of the menu', async () => {
  const { GanttSettings } = await openDesignSystem();
  let kept = JSON.stringify({ lang: 'en', theme: 'dark', navFolded: ['governance'], navMore: true });
  const localStorage = {
    getItem: () => kept,
    setItem: (_key: string, value: string) => {
      kept = value;
    },
  };
  Object.assign(window, { localStorage });
  const host = mountedWith(makeSeen<object>(), { GanttSettings });
  const chosen: (() => void)[] = [];
  renderWithLanguage(host, pageRoot(host), ({ onLang }) => {
    chosen.push(() => {
      onLang('uk');
    });
    return { type: 'Screen', props: {}, key: null };
  });
  chosen[0]?.();
  const { lang, theme, navFolded, navMore } = { navFolded: null, navMore: null, ...GanttSettings.load() };
  assert.deepEqual([lang, theme, navFolded, navMore], ['uk', 'dark', ['governance'], true]);
});
