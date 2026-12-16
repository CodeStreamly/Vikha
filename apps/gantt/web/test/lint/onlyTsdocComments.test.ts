// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/only-tsdoc-comments`: every comment but a TSDoc block or a tooling directive is reported.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings } from './probe.ts';

/** Snippets the rule reports, by what they hold. */
const REPORTED: [string, string, string[]][] = [
  ['a line comment', 'const a = 1; // why\n', ['1:banned']],
  ['a plain block comment', '/* why */\nconst a = 1;\n', ['1:banned']],
  ['an empty block comment', '/**/\nconst a = 1;\n', ['1:banned']],
  ['a line comment inside a function', 'function f(): void {\n  // why\n}\n', ['2:banned']],
  ['prose that mentions ESLint', 'const a = 1; // see eslint docs\n', ['1:banned']],
  ['a block comment shaped like a reference', '/*/ <reference path="a.ts" /> */\nconst a = 1;\n', ['1:banned']],
  ['four slashes, which are no reference', '//// <reference path="a.ts" />\nconst a = 1;\n', ['1:banned']],
  ['a line comment under a shebang', '#!/usr/bin/env node\n// why\nconst a = 1;\n', ['2:banned']],
  ['prose that mentions SPDX', 'const a = 1; // see the SPDX-License-Identifier line\n', ['1:banned']],
  [
    'an SPDX tag in a plain block comment',
    '/* SPDX-License-Identifier: AGPL-3.0-only */\nconst a = 1;\n',
    ['1:banned'],
  ],
];

/** Snippets the rule leaves alone, by what they hold. */
const ALLOWED: [string, string, string][] = [
  ['a TSDoc block', '/** Why. */\nconst a = 1;\n', 'probe.ts'],
  ['the shebang of a TypeScript script', '#!/usr/bin/env node\nconst a = 1;\n', 'probe.ts'],
  ['the shebang of a JavaScript script', '#!/usr/bin/env node\nconst a = 1;\n', 'probe.js'],
  ['a triple-slash reference', '/// <reference types="node" />\nconst a = 1;\n', 'probe.ts'],
  ['an ESLint inline configuration', '/* eslint no-console: "off" */\nconst a = 1;\n', 'probe.ts'],
  ['an ESLint disable directive', 'const a = 1; // eslint-disable-line vikha/no-ticket-key\n', 'probe.ts'],
  ['a globals directive', '/* globals window */\nconst a = 1;\n', 'probe.js'],
  ['a global directive', '/* global window */\nconst a = 1;\n', 'probe.js'],
  ['a bare ESLint directive', '/* eslint-enable */\nconst a = 1;\n', 'probe.ts'],
  ['a triple-slash reference with no space', '///<reference types="node" />\nconst a = 1;\n', 'probe.ts'],
  [
    'the SPDX licence lines',
    '// SPDX-FileCopyrightText: 2026 Acme\n// SPDX-License-Identifier: MIT\nconst a = 1;\n',
    'probe.ts',
  ],
  [
    'the SPDX lines under a shebang',
    '#!/usr/bin/env node\n// SPDX-License-Identifier: MIT\nconst a = 1;\n',
    'probe.js',
  ],
];

for (const [what, code, expected] of REPORTED) {
  void test(`reports ${what}`, () => {
    assert.deepEqual(findings('only-tsdoc-comments', code), expected);
  });
}

for (const [what, code, file] of ALLOWED) {
  void test(`leaves ${what} alone`, () => {
    assert.deepEqual(findings('only-tsdoc-comments', code, file), []);
  });
}
