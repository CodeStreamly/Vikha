// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-ticket-key`: no tracker key (a project prefix, a dash and a number) in a comment.
 *
 * @remarks
 * A key in a comment is history: why the code came to be belongs to git and the task, while the comment says what the
 * code is. A standard's name with a number (`UTF-8`, `ISO-8601`, `SHA-256`) is not a key.
 */
import { commentRule } from '../commentRule.ts';

/** Anything shaped like a tracker key (capitals and digits, a dash, a number) whose prefix is not a standard's. */
const KEY = /\b(?!(?:AGPL|ECMA|GPL|ISO|LGPL|RFC|SHA|UTF)-)[A-Z][A-Z0-9]+-\d+\b/;

/** The rule module. */
export const noTicketKey = commentRule(
  {
    type: 'suggestion',
    docs: { description: 'No tracker key in a comment: a comment says what the code is, not where it came from.' },
    schema: [],
    messages: {
      key:
        '{{key}} is a tracker key: say what the code does instead; the history belongs to git and the task ' +
        '(.claude/rules/code-documentation.md).',
    },
  },
  (comment) => {
    const found = KEY.exec(comment.value);
    return found === null ? null : { messageId: 'key', data: { key: found[0] } };
  },
);
