// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/test-file-header`: a test file opens with exactly one TSDoc block saying what it pins down.
 *
 * @remarks
 * The block comes before the first statement and is the only comment there but the SPDX licence lines above it; a
 * file with no statement at all must still open with it. Inside a test the name is the spec
 * (`vikha/no-comment-in-test`), so this block is where a file explains what its tests share.
 */
import type { Rule } from 'eslint';
import { isSpdxLine, isTsdoc } from '../syntax.ts';

/** The rule module. */
export const testFileHeader: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'A test file opens with exactly one TSDoc block saying what the file pins down.' },
    schema: [],
    messages: {
      missing:
        'A test file opens with one TSDoc block saying what it pins down, before the first import ' +
        '(.claude/rules/code-documentation.md).',
      extra: 'One header block per test file: fold this into it, or drop it.',
    },
  },
  create(context) {
    return {
      Program(program): void {
        const { sourceCode } = context;
        const [first] = program.body;
        const leading = first === undefined ? sourceCode.getAllComments() : sourceCode.getCommentsBefore(first);
        const [header, ...extra] = leading.filter((comment) => !isSpdxLine(comment));
        if (header === undefined || !isTsdoc(header)) {
          context.report({ loc: { line: 1, column: 0 }, messageId: 'missing' });
        }
        for (const comment of extra) context.report({ node: comment, messageId: 'extra' });
      },
    };
  },
};
