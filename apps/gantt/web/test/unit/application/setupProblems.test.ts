// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where problems go in the workspace's settings window (#324, AC6): shown as the server keeps it, sent as the window
 * leaves it with only the chosen address, and a field left filled under another choice not taken for a part Vikha
 * does not keep.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeOf, viewAfter } from '../../../src/application/setupChange.ts';
import { setupOf, unkeptParts } from '../../../src/application/setupParts.ts';
import { makeEmail } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

void test('AC6: the window shows where problems go as the server keeps it, each address field empty but the chosen one', () => {
  const shown = [
    setupOf(makeWorkspaceView(), null).problems,
    setupOf(makeWorkspaceView({ problems: { to: 'email', email: makeEmail('help') } }), null).problems,
    setupOf(makeWorkspaceView({ problems: { to: 'link', link: 'https://forms.lumen.example' } }), null).problems,
    setupOf(makeWorkspaceView({ problems: { to: 'off' } }), null).problems,
  ];
  assert.deepEqual(shown, [
    { to: 'github', link: '', email: '' },
    { to: 'email', link: '', email: makeEmail('help') },
    { to: 'link', link: 'https://forms.lumen.example', email: '' },
    { to: 'off', link: '', email: '' },
  ]);
});

void test('AC6: a save sends the choice with only its own address, and nothing chosen sends GitHub', () => {
  const setup = setupOf(makeWorkspaceView(), null);
  const { problems: _shown, ...unchosen } = setup;
  const asked = (problems?: NonNullable<typeof setup.problems>) =>
    changeOf(problems === undefined ? unchosen : { ...setup, problems }, makeWorkspaceView()).problems;
  assert.deepEqual(
    [
      asked({ to: 'link', link: 'https://forms.lumen.example', email: makeEmail('help') }),
      asked({ to: 'email', link: 'https://forms.lumen.example', email: makeEmail('help') }),
      asked({ to: 'off', link: 'https://forms.lumen.example' }),
      asked({ to: 'github', email: makeEmail('help') }),
      asked({ to: 'link' }),
      asked(),
    ],
    [
      { to: 'link', link: 'https://forms.lumen.example' },
      { to: 'email', email: makeEmail('help') },
      { to: 'off' },
      { to: 'github' },
      { to: 'link', link: '' },
      { to: 'github' },
    ],
  );
});

void test('AC6: a change of where problems go is kept, a field left filled under another choice too, and read after', () => {
  const view = makeWorkspaceView({ problems: { to: 'email', email: makeEmail('help') } });
  const problems = { to: 'link' as const, link: 'https://forms.lumen.example', email: makeEmail('help') };
  const next = { ...setupOf(view, null), problems };
  assert.deepEqual(
    [unkeptParts(next, view), viewAfter(view, changeOf(next, view)).problems],
    [[], { to: 'link', link: 'https://forms.lumen.example' }],
  );
});
