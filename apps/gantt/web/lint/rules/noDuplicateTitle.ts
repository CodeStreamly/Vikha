// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-duplicate-title`: two tests of one file, or two subtests of one test, never share a title.
 *
 * @remarks
 * A report names a test by its title, so two tests with one title hide which of them failed, and one of them is
 * often a copy that tests nothing new. Only a title written out is compared (a string, or a template with no value
 * in it); a title made in a loop or held in a value is the code's to keep unique.
 */
import type { Rule } from 'eslint';
import { testBody, testKind, type Call, type EsNode } from '../syntax.ts';

/** The text of a template with no value in it, or null for any other node. */
function plainTemplate(node: EsNode | undefined): string | null {
  if (node?.type !== 'TemplateLiteral' || node.expressions.length > 0) return null;
  return node.quasis.map((quasi) => quasi.value.cooked).join('');
}

/** A test's title when it is written out, or null when it is made at run time. */
function writtenTitle(call: Call): string | null {
  const first: EsNode | undefined = call.arguments[0];
  if (first?.type !== 'Literal') return plainTemplate(first);
  return typeof first.value === 'string' ? first.value : null;
}

/** The rule module. */
export const noDuplicateTitle: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Two tests of one file, or two subtests of one test, never share a title.' },
    schema: [],
    messages: {
      duplicate: 'Another test here has the title {{title}}: give each test a title of its own.',
    },
  },
  create(context) {
    const scopes: Set<string>[] = [new Set()];
    return {
      CallExpression(call): void {
        if (testKind(call) === 'none') return;
        const title = writtenTitle(call);
        const seen = scopes.at(-1);
        if (title !== null && seen?.has(title) === true)
          context.report({ node: call, messageId: 'duplicate', data: { title } });
        if (title !== null) seen?.add(title);
        if (testBody(call) !== null) scopes.push(new Set());
      },
      'CallExpression:exit'(call: Call): void {
        if (testKind(call) !== 'none' && testBody(call) !== null) scopes.pop();
      },
    };
  },
};
