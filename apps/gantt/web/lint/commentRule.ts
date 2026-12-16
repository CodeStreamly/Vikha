// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A rule that judges each comment of a file on its own, the shape both comment rules share.
 */
import type { Rule } from 'eslint';
import type { Comment } from './syntax.ts';

/** What to report about one comment: the message, and the values it names. */
interface Finding {
  readonly messageId: string;
  readonly data?: Record<string, string>;
}

/** The rule that reports, for every comment of a file, what `judge` finds in it, if anything. */
export function commentRule(meta: Rule.RuleMetaData, judge: (comment: Comment) => Finding | null): Rule.RuleModule {
  return {
    meta,
    create(context) {
      return {
        Program(): void {
          for (const comment of context.sourceCode.getAllComments()) {
            const finding = judge(comment);
            if (finding !== null) context.report({ node: comment, ...finding });
          }
        },
      };
    },
  };
}
