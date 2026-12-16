// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * `presentation/` mounts only the design system's components: an element, a style, a class or markup of its own is
 * refused there, and the page's configuration applies the refusal to every file of the folder.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint, Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { DESIGN_SYSTEM_ONLY } from '../../lint/drawing.ts';

/** The page's folder, where its `eslint.config.mjs` is. */
const PAGE = import.meta.dirname.replace(/\/test\/lint$/, '');

/** How many lines of a snippet the restrictions report (`.tsx` when it holds JSX). */
function refusals(code: string, file = 'src/presentation/probe.ts'): number {
  const config: Linter.Config[] = [
    {
      files: ['**/*.ts', '**/*.tsx'],
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      rules: { 'no-restricted-syntax': ['error', ...DESIGN_SYSTEM_ONLY] },
    },
  ];
  return new Set(new Linter({ cwd: PAGE }).verify(code, config, `${PAGE}/${file}`).map(({ line }) => line)).size;
}

/** What `presentation/` may not do, one snippet each. */
const REFUSED: [string, string, string?][] = [
  ['an element made by its tag', "React.createElement('div', null);\n"],
  ['an element made by a tag in a template', 'React.createElement(`span`, null);\n'],
  ['an element made on the document', "document.createElement('style');\n"],
  ["an element made on a window's document", "deps.window.document.createElement('div');\n"],
  ['an SVG element made on the document', "window.document.createElementNS(ns, 'svg');\n"],
  ['a style prop', 'React.createElement(GanttApp, { style: { color: 1 } });\n'],
  ['a class prop', "React.createElement(GanttApp, { className: 'wide' });\n"],
  ['raw markup as a prop', 'React.createElement(GanttApp, { dangerouslySetInnerHTML: html });\n'],
  ['an inline style set on a node', "host.style.color = 'red';\n"],
  ['CSS text set on a node', "host.style.cssText = 'color: red';\n"],
  ['a class set on a node', "host.className = 'wide';\n"],
  ['a class added to a node', "host.classList.add('wide');\n"],
  ['markup written into a node', "host.innerHTML = '<b>x</b>';\n"],
  ['markup inserted beside a node', "host.insertAdjacentHTML('beforeend', '<b>x</b>');\n"],
  ['a style attribute', "host.setAttribute('style', 'color: red');\n"],
  ['a class attribute', "host.setAttribute('class', 'wide');\n"],
  ['a stylesheet of its own', 'const sheet = new CSSStyleSheet();\n'],
  ['a rule added to a stylesheet', "sheet.insertRule('a {}');\n"],
  ['a stylesheet adopted by the document', 'document.adoptedStyleSheets = [sheet];\n'],
  ['a tag in JSX', 'const a = <div />;\n', 'src/presentation/probe.tsx'],
  ['a style in JSX', 'const a = <GanttApp style={{ color: 1 }} />;\n', 'src/presentation/probe.tsx'],
  ['a class in JSX', "const a = <GanttApp className='wide' />;\n", 'src/presentation/probe.tsx'],
];

for (const [what, code, file] of REFUSED) {
  void test(`${what} is refused in presentation/`, () => {
    assert.equal(refusals(code, file), 1);
  });
}

/** What `presentation/` does today, one snippet each. */
const ALLOWED: [string, string, string?][] = [
  ['a design-system component mounted with its props', 'root.render(React.createElement(GanttApp, props));\n'],
  ['a component taken from the design system by name', 'React.createElement(window.Vikha.GanttApp, props);\n'],
  ['the root found on the document', "const host = deps.window.document.getElementById('root');\n"],
  ['an attribute that is no style', "host.setAttribute('aria-busy', 'true');\n"],
  ['a component in JSX', 'const a = <GanttApp plan={plan} />;\n', 'src/presentation/probe.tsx'],
];

for (const [what, code, file] of ALLOWED) {
  void test(`${what} is allowed in presentation/`, () => {
    assert.equal(refusals(code, file), 0);
  });
}

void test('the page applies the restrictions to every file of presentation/', async () => {
  const config: unknown = await new ESLint({ cwd: PAGE }).calculateConfigForFile('src/presentation/ganttPage.ts');
  const rules = typeof config === 'object' && config !== null && 'rules' in config ? config.rules : null;
  const setting: unknown =
    typeof rules === 'object' && rules !== null && 'no-restricted-syntax' in rules
      ? rules['no-restricted-syntax']
      : null;
  assert.deepEqual(setting, [2, ...DESIGN_SYSTEM_ONLY]);
});
