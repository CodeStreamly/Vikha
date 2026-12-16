// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The syntax-tree helpers the local ESLint rules share.
 *
 * @remarks
 * Node types are read off ESLint's own method signatures, so the rules need no ESTree package of their own. A test
 * here is a `node:test` test: `test(...)`, `it(...)`, `test.only(...)`, a subtest `t.test(...)`; `test.skip(...)` and its
 * placeholder sibling declare a test that is not run.
 */
import type { SourceCode } from 'eslint';

/** Any node of the syntax tree ESLint hands a rule. */
export type EsNode = Parameters<SourceCode['getCommentsInside']>[0];

/** A call, such as `test('name', () => {})` or `assert.equal(a, b)`. */
export type Call = Extract<EsNode, { type: 'CallExpression' }>;

/** A function written as an argument: what a test runs. */
type Callback = Extract<EsNode, { type: 'ArrowFunctionExpression' | 'FunctionExpression' }>;

/** A comment, line or block. */
export type Comment = ReturnType<SourceCode['getAllComments']>[number];

/** A call that asserts: `assert`, `assert.*`, `t.assert.*`, or a helper whose name starts with assert or expect. */
const ASSERTING = /^(?:assert|expect)(?:[A-Z]|$)/;

/** A fixture builder's name (`makeItem`, `createClock`, `buildPlan`, `fakeNbu`): test data, never the code under test. */
export const FIXTURE_NAME = /^(?:create|make|build|fake)[A-Z]/;

/** The node types of a function, whose body runs apart from the code around it. */
const FUNCTION_TYPES = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);

/** The names that declare a test. */
const TEST_NAMES = new Set(['test', 'it']);

/** Whether a comment is a TSDoc block, the one comment the code may carry. */
export function isTsdoc(comment: Comment): boolean {
  return comment.type === 'Block' && comment.value.startsWith('*');
}

/** An SPDX tag line, `// SPDX-License-Identifier: ...` or `// SPDX-FileCopyrightText: ...`, the text after `//`. */
const SPDX_TAG = /^ SPDX-[A-Za-z-]+: \S/;

/** Whether a comment is an SPDX licence line, which tools read and every source file opens with. */
export function isSpdxLine(comment: Comment): boolean {
  return comment.type === 'Line' && SPDX_TAG.test(comment.value);
}

/** Whether a value read off a node is itself a node. */
function isNode(value: unknown): value is EsNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

/** The nodes directly under a node, as ESLint's visitor keys list them. */
function children(sourceCode: SourceCode, node: EsNode): EsNode[] {
  const fields: Record<string, unknown> = { ...node };
  return [...new Set(sourceCode.visitorKeys[node.type])].flatMap((key) => {
    const value: unknown = fields[key];
    const values: unknown[] = Array.isArray(value) ? value : [value];
    return values.filter(isNode);
  });
}

/** Whether any node of a subtree, the root included, passes `test`. */
export function someNode(sourceCode: SourceCode, node: EsNode, test: (node: EsNode) => boolean): boolean {
  return test(node) || children(sourceCode, node).some((child) => someNode(sourceCode, child, test));
}

/** Whether a subtree throws outside any function nested in it: a `throw` that runs where the subtree runs. */
export function throwsDirectly(sourceCode: SourceCode, node: EsNode): boolean {
  if (node.type === 'ThrowStatement') return true;
  return children(sourceCode, node).some(
    (child) => !FUNCTION_TYPES.has(child.type) && throwsDirectly(sourceCode, child),
  );
}

/** Calls `visit` on every call in a subtree, the root included, outer calls first. */
export function forEachCall(sourceCode: SourceCode, node: EsNode, visit: (call: Call) => void): void {
  if (node.type === 'CallExpression') visit(node);
  for (const child of children(sourceCode, node)) forEachCall(sourceCode, child, visit);
}

/** The name of a member read with a dot (`equal` in `assert.equal`), or null for anything else. */
export function memberName(node: EsNode): string | null {
  return node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
    ? node.property.name
    : null;
}

/** Whether a call asserts something: `assert(...)`, `assert.equal(...)`, `t.assert.ok(...)`, `expectSaved(...)`. */
export function isAssertion(call: Call): boolean {
  let callee: EsNode = call.callee;
  while (callee.type === 'MemberExpression') {
    if (ASSERTING.test(memberName(callee) ?? '')) return true;
    callee = callee.object;
  }
  return callee.type === 'Identifier' && ASSERTING.test(callee.name);
}

/** What the member read off `test` or `it` declares: `only` runs, `skip` and its placeholder sibling are not run. */
function memberKind(member: string | null): 'test' | 'exempt' | 'none' {
  if (member === 'only') return 'test';
  return member === 'skip' || member === 'todo' ? 'exempt' : 'none';
}

/** What a call is to `node:test`: a test that must assert, a skipped or unwritten one, or no test at all. */
export function testKind(call: Call): 'test' | 'exempt' | 'none' {
  const { callee } = call;
  if (callee.type === 'Identifier') return TEST_NAMES.has(callee.name) ? 'test' : 'none';
  const member = memberName(callee);
  if (member === 'test') return 'test';
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return 'none';
  return TEST_NAMES.has(callee.object.name) ? memberKind(member) : 'none';
}

/** The function a test runs: its last argument that is a function, or null when it has none. */
export function testBody(call: Call): Callback | null {
  const callbacks = call.arguments.filter(
    (argument): argument is Callback =>
      argument.type === 'ArrowFunctionExpression' || argument.type === 'FunctionExpression',
  );
  return callbacks.at(-1) ?? null;
}
