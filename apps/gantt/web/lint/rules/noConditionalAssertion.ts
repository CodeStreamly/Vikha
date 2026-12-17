// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-conditional-assertion`: an assertion of a test always runs, never only under a branch or a loop.
 *
 * @remarks
 * An assertion under an `if`, a ternary, `&&` or `??`, a `switch`, a `catch`, an optional call, a loop or the callback
 * of `forEach`, `map` and their kin runs only when the branch is taken or the list is not empty, so the test passes
 * when it should fail. Collect the values and assert on them once. Only the way from the assertion up to its test's
 * function counts: a test declared in a loop, and a helper with branches of its own, are not held.
 */
import type { Rule } from 'eslint';
import { problemRule } from '../problemRule.ts';
import { isAssertion, memberName, testBody, testKind, type EsNode } from '../syntax.ts';

/** The node types under which code runs only on a branch, or once per item. */
const BRANCHING = new Set([
  'IfStatement',
  'ConditionalExpression',
  'LogicalExpression',
  'SwitchCase',
  'CatchClause',
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'DoWhileStatement',
]);

/** The array methods whose callback runs once per item. */
const PER_ITEM = new Set(['forEach', 'map', 'flatMap', 'filter', 'some', 'every', 'find', 'reduce']);

/** The node types of a function. */
const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);

/** Whether a function is the one a test runs. */
function isTestFunction(fn: EsNode, holder: EsNode | undefined): boolean {
  return holder?.type === 'CallExpression' && testKind(holder) !== 'none' && testBody(holder) === fn;
}

/** Whether a function is the callback of a per-item array method. */
function isPerItem(holder: EsNode | undefined): boolean {
  return holder?.type === 'CallExpression' && PER_ITEM.has(memberName(holder.callee) ?? '');
}

/** Whether a node branches what runs inside it: a branching statement or expression, or an optional call. */
function branches(node: EsNode): boolean {
  return BRANCHING.has(node.type) || (node.type === 'CallExpression' && node.optional);
}

/**
 * Whether an assertion, with its ancestors from the root, runs only on a branch of its test.
 *
 * @remarks
 * Walks up from the assertion to the nearest function: a branch on the way counts if that function is a test's, and
 * the callback of a per-item method counts by itself; any other function is a helper, and the assertion is its own.
 */
function isConditional(ancestors: readonly EsNode[]): boolean {
  const upward = [...ancestors].reverse();
  let isBranched = false;
  for (const [index, node] of upward.entries()) {
    if (FUNCTIONS.has(node.type)) {
      const holder = upward[index + 1];
      return isPerItem(holder) || (isBranched && isTestFunction(node, holder));
    }
    isBranched ||= branches(node);
  }
  return false;
}

/** The rule module. */
export const noConditionalAssertion: Rule.RuleModule = problemRule(
  'An assertion of a test always runs, never only under a branch or a loop.',
  {
    conditional:
      'This assertion runs only on a branch or once per item, so the test can pass without it: collect the ' +
      'values and assert on them once.',
  },
  (context) => {
    const { sourceCode } = context;
    return {
      CallExpression(call): void {
        if (isAssertion(call) && isConditional(sourceCode.getAncestors(call))) {
          context.report({ node: call, messageId: 'conditional' });
        }
      },
    };
  },
);
