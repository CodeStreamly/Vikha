/**
 * The rule `vikha/test-file-header`: a test file opens with exactly one TSDoc block, before its first statement.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings } from './probe.ts';

/** Files and what the rule reports in each, by what they hold. */
const CASES: [string, string, string[]][] = [
  ['passes one TSDoc block before the first import', "/** What. */\nimport a from 'a';\n", []],
  ['passes a file that is only its header block', '/** What. */\n', []],
  ['passes comments after the first statement', '/** What. */\nconst a = 1;\n/** Later. */\n', []],
  ['reports a file with no comment', 'const a = 1;\n', ['1:missing']],
  ['reports an empty file', '', ['1:missing']],
  ['reports a line comment in place of the block', '// What\nconst a = 1;\n', ['1:missing']],
  ['reports a second block before the first statement', '/** What. */\n/** More. */\nconst a = 1;\n', ['2:extra']],
];

for (const [spec, code, expected] of CASES) {
  void test(spec, () => {
    assert.deepEqual(findings('test-file-header', code), expected);
  });
}
