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

/** The names that declare a test. */
const TEST_NAMES = new Set(['test', 'it']);

/** Whether a comment is a TSDoc block, the one comment the code may carry. */
export function isTsdoc(comment: Comment): boolean {
  return comment.type === 'Block' && comment.value.startsWith('*');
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

/** What a call is to `node:test`: a test that must assert, a skipped or unwritten one, or no test at all. */
export function testKind(call: Call): 'test' | 'exempt' | 'none' {
  const { callee } = call;
  if (callee.type === 'Identifier') return TEST_NAMES.has(callee.name) ? 'test' : 'none';
  const member = memberName(callee);
  if (member === 'test') return 'test';
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return 'none';
  if (!TEST_NAMES.has(callee.object.name)) return 'none';
  if (member === 'only') return 'test';
  return member === 'skip' || member === 'todo' ? 'exempt' : 'none';
}

/** The function a test runs: its last argument that is a function, or null when it has none. */
export function testBody(call: Call): Callback | null {
  const callbacks = call.arguments.filter(
    (argument): argument is Callback =>
      argument.type === 'ArrowFunctionExpression' || argument.type === 'FunctionExpression',
  );
  return callbacks.at(-1) ?? null;
}
