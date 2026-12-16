// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/test-file-header`: a test file opens with exactly one TSDoc block, before its first statement.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings } from './probe.ts';

/** The licence lines every source file opens with. */
const SPDX = '// SPDX-FileCopyrightText: 2026 Acme\n// SPDX-License-Identifier: AGPL-3.0-only\n';

/** Files and what the rule reports in each, by what they hold. */
const CASES: [string, string, string[]][] = [
  ['passes one TSDoc block before the first import', "/** What. */\nimport a from 'a';\n", []],
  ['passes a file that is only its header block', '/** What. */\n', []],
  ['passes comments after the first statement', '/** What. */\nconst a = 1;\n/** Later. */\n', []],
  ['reports a file with no comment', 'const a = 1;\n', ['1:missing']],
  ['reports an empty file', '', ['1:missing']],
  ['reports a line comment in place of the block', '// What\nconst a = 1;\n', ['1:missing']],
  ['reports a second block before the first statement', '/** What. */\n/** More. */\nconst a = 1;\n', ['2:extra']],
  ['passes the SPDX licence lines above the block', `${SPDX}/** What. */\nimport a from 'a';\n`, []],
  ['reports SPDX lines with no block after them', `${SPDX}const a = 1;\n`, ['1:missing']],
  [
    'reports prose between the SPDX lines and the block',
    `${SPDX}// why\n/** What. */\nconst a = 1;\n`,
    ['1:missing', '4:extra'],
  ],
];

for (const [spec, code, expected] of CASES) {
  void test(spec, () => {
    assert.deepEqual(findings('test-file-header', code), expected);
  });
}
