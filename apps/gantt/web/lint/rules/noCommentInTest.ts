// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-comment-in-test`: no comment of any kind inside the function a test runs.
 *
 * @remarks
 * The test's name is its spec: what a comment inside would explain goes into the name, or into the file's header
 * block when every test of the file shares it.
 */
import type { Rule } from 'eslint';
import { testBody, testKind, type Comment } from '../syntax.ts';

/** The rule module. */
export const noCommentInTest: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'No comment inside a test: the test name is the spec.' },
    schema: [],
    messages: {
      comment:
        'No comment inside a test: say it in the test name, or in the file header when every test shares it ' +
        '(.claude/rules/code-documentation.md).',
    },
  },
  create(context) {
    const reported = new Set<Comment>();
    return {
      CallExpression(call): void {
        const body = testKind(call) === 'none' ? null : testBody(call);
        if (body === null) return;
        for (const comment of context.sourceCode.getCommentsInside(body.body)) {
          if (reported.has(comment)) continue;
          reported.add(comment);
          context.report({ node: comment, messageId: 'comment' });
        }
      },
    };
  },
};
