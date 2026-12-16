// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/only-tsdoc-comments`: a TSDoc block is the only comment the code carries.
 *
 * @remarks
 * Every `//` line and every plain block comment is reported, wherever it sits, which the core rules cannot do since
 * comments are not nodes. Tooling directives are not prose and pass: a shebang, the SPDX licence lines, a TypeScript
 * triple-slash reference, and ESLint's own directives, which `eslint-comments/no-use` refuses with its own message.
 */
import { commentRule } from '../commentRule.ts';
import { isSpdxLine, isTsdoc, type Comment } from '../syntax.ts';

/** An ESLint directive: `eslint-disable...`, `eslint rule: off`, `global x`, `globals x`. */
const ESLINT_DIRECTIVE = /^(?:eslint(?:-\S+)?|globals?)(?:\s|$)/;

/** A TypeScript triple-slash directive, the text after the first two slashes. */
const TRIPLE_SLASH = /^\/\s*<(?:reference|amd-module|amd-dependency)\b/;

/** Whether a comment is a tooling directive rather than prose. */
function isDirective(comment: Comment): boolean {
  if ((comment.type as string) === 'Shebang') return true;
  if (isSpdxLine(comment) || (comment.type === 'Line' && TRIPLE_SLASH.test(comment.value))) return true;
  return ESLINT_DIRECTIVE.test(comment.value.trim());
}

/** The rule module. */
export const onlyTsdocComments = commentRule(
  {
    type: 'suggestion',
    docs: { description: 'Allow only TSDoc block comments: no `//` and no plain block comments.' },
    schema: [],
    messages: {
      banned:
        'Only TSDoc blocks (/** ... */) are allowed: write it as the TSDoc block of the code it explains, or drop ' +
        'it (.claude/rules/code-documentation.md).',
    },
  },
  (comment) => (isTsdoc(comment) || isDirective(comment) ? null : { messageId: 'banned' }),
);
