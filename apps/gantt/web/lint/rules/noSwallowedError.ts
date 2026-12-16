// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-swallowed-error`: every handler of an error hands the error on.
 *
 * @remarks
 * A handler is a `catch` clause, the function given to `.catch(...)`, and the second function given to
 * `.then(...)`. It passes when it throws (outside any function nested in it), or when it reads the error it caught
 * into what it produces: a `return`, `yield` or `throw` value, an arrow's expression body, or an argument of a call,
 * such as `reporter.report(error, context)` or a failure result `{ ok: false, error }`. An empty handler, a `catch`
 * that binds nothing, and a handler that binds the error and never hands it on are reported. Python holds the same
 * contract in `scripts/checks/swallowed.py`.
 */
import type { Rule, SourceCode } from 'eslint';
import { memberName, someNode, throwsDirectly, type Call, type EsNode } from '../syntax.ts';

/** A function given as a handler. */
type Handler = Extract<EsNode, { type: 'ArrowFunctionExpression' | 'FunctionExpression' }>;

/** A `catch` clause. */
type CatchClause = Extract<EsNode, { type: 'CatchClause' }>;

/** The statements and expressions whose value leaves the handler. */
const CARRIERS = new Set(['ReturnStatement', 'ThrowStatement', 'YieldExpression']);

/** Whether a node is a function written in place, the only handler the rule can read. */
function isHandler(node: EsNode | undefined): node is Handler {
  return node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';
}

/** The handler a promise call is given for a rejection: `.catch(fn)` or `.then(ok, fn)`, else null. */
function rejectionHandler(call: Call): Handler | null {
  const member = memberName(call.callee);
  const handler = member === 'catch' ? call.arguments[0] : member === 'then' ? call.arguments[1] : undefined;
  return isHandler(handler) ? handler : null;
}

/** Whether a node hands a read of the error on: it is returned, thrown or yielded, or an argument of a call. */
function handsOn(sourceCode: SourceCode, node: EsNode, isRead: (node: EsNode) => boolean): boolean {
  if (CARRIERS.has(node.type)) return someNode(sourceCode, node, isRead);
  if (node.type !== 'CallExpression' && node.type !== 'NewExpression') return false;
  return node.arguments.some((argument) => someNode(sourceCode, argument, isRead));
}

/** Whether the handler hands on a read of the error it bound, including as an arrow's expression body. */
function carried(sourceCode: SourceCode, handler: Handler | CatchClause, isRead: (node: EsNode) => boolean): boolean {
  if (handler.type === 'ArrowFunctionExpression' && handler.body.type !== 'BlockStatement') {
    return someNode(sourceCode, handler.body, isRead);
  }
  return someNode(sourceCode, handler.body, (node) => handsOn(sourceCode, node, isRead));
}

/** The rule module. */
export const noSwallowedError: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Every error handler throws, reports the error, or returns a result that carries it.' },
    schema: [],
    messages: {
      swallowed:
        'This handler swallows the error: throw it, pass it to reporter.report(error, context), or return a result ' +
        'that carries it (.claude/rules/errors.md).',
    },
  },
  create(context) {
    const { sourceCode } = context;

    /** Report the handler unless it throws or hands on an error it bound. */
    const judge = (handler: Handler | CatchClause): void => {
      if (throwsDirectly(sourceCode, handler.body)) return;
      const reads = new Set<unknown>(
        sourceCode
          .getDeclaredVariables(handler)
          .filter((variable) => variable.defs.some((def) => def.type !== 'FunctionName'))
          .flatMap((variable) => variable.references.map((reference) => reference.identifier)),
      );
      if (carried(sourceCode, handler, (node) => reads.has(node))) return;
      context.report({ node: handler, messageId: 'swallowed' });
    };

    return {
      CatchClause(clause): void {
        judge(clause);
      },
      CallExpression(call): void {
        const handler = rejectionHandler(call);
        if (handler !== null) judge(handler);
      },
    };
  },
};
