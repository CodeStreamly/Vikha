// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/max-test-lines`: in a test file, a test's function holds at most 30 lines, any other function 40.
 *
 * @remarks
 * Lines are counted as ESLint's `max-lines-per-function` counts them with blank and comment lines skipped, from the
 * function's first line to its last. A group (the function of `describe(...)` or `suite(...)`, or of a test that runs
 * subtests) is held by nothing: each of its tests answers for itself. The configuration turns
 * `max-lines-per-function` off in test files and this rule on.
 */
import type { Rule, SourceCode } from 'eslint';
import { forEachCall, testBody, testKind, type Call, type Comment, type EsNode } from '../syntax.ts';

/** The most lines the function of one test may hold. */
const TEST_LINES = 30;

/** The most lines any other function of a test file may hold. */
const FUNCTION_LINES = 40;

/** The names that declare a group of tests. */
const GROUP_NAMES = new Set(['describe', 'suite']);

/** Whether a call declares a group: `describe(...)`, `suite(...)` or one of their members, such as `describe.only`. */
function declaresGroup(call: Call): boolean {
  const { callee } = call;
  const named = callee.type === 'MemberExpression' ? callee.object : callee;
  return named.type === 'Identifier' && GROUP_NAMES.has(named.name);
}

/** The lines of a comment that hold nothing but the comment. */
function commentLines(sourceCode: SourceCode, comment: Comment): number[] {
  const { start, end } = sourceCode.getLoc(comment);
  const lines = sourceCode.lines.slice(start.line - 1, end.line);
  return lines.flatMap((text, index) => {
    const before = index === 0 ? text.slice(0, start.column) : '';
    const after = index === lines.length - 1 ? text.slice(end.column) : '';
    return (before + after).trim() === '' ? [start.line + index] : [];
  });
}

/** The lines of a function that count: neither blank nor only a comment. */
function countedLines(sourceCode: SourceCode, fn: EsNode): number {
  const { start, end } = sourceCode.getLoc(fn);
  const skipped = new Set(sourceCode.getCommentsInside(fn).flatMap((comment) => commentLines(sourceCode, comment)));
  const lines = sourceCode.lines.slice(start.line - 1, end.line);
  return lines.filter((text, index) => !skipped.has(start.line + index) && text.trim() !== '').length;
}

/** Whether a function body runs a test of its own, which makes its test a group. */
function runsSubtests(sourceCode: SourceCode, fn: EsNode): boolean {
  let hasTest = false;
  forEachCall(sourceCode, fn, (call) => {
    hasTest ||= testKind(call) !== 'none';
  });
  return hasTest;
}

/** The limit of a function by what calls it: a test's 30, a group's none (null), any other function's 40. */
function limitOf(sourceCode: SourceCode, fn: Rule.Node): number | null {
  const call = fn.parent;
  if (call?.type !== 'CallExpression') return FUNCTION_LINES;
  if (declaresGroup(call)) return null;
  if (testKind(call) === 'none' || testBody(call) !== fn) return FUNCTION_LINES;
  return runsSubtests(sourceCode, fn) ? null : TEST_LINES;
}

/** The rule module. */
export const maxTestLines: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'A test holds at most 30 lines and any other function of a test file at most 40.' },
    schema: [],
    messages: {
      long: 'This function holds {{lines}} lines, more than its {{limit}}: split it, or move setup into a fixture.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      ':function'(fn: Rule.Node): void {
        const limit = limitOf(sourceCode, fn);
        const lines = countedLines(sourceCode, fn);
        if (limit === null || lines <= limit) return;
        context.report({ node: fn, messageId: 'long', data: { lines: String(lines), limit: String(limit) } });
      },
    };
  },
};
