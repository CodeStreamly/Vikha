// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A rule that reports a problem in the code, with no options: the shape the test rules share.
 */
import type { Rule } from 'eslint';

/** The rule of this description and these messages, whose listeners `create` makes for each file. */
export function problemRule(
  description: string,
  messages: Record<string, string>,
  create: (context: Rule.RuleContext) => Rule.RuleListener,
): Rule.RuleModule {
  return { meta: { type: 'problem', docs: { description }, schema: [], messages }, create };
}
