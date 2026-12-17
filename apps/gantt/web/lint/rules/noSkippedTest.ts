// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-skipped-test`: no test or suite is focused, skipped, a placeholder or run on a condition.
 *
 * @remarks
 * A focused test turns the rest of the file off, and a skipped one is green without running: either way the run
 * proves less than it says. Reported: a focus, a skip, a placeholder and a skip on a condition (`skipIf`, `runIf`)
 * read off `test`, `it`, `describe` or `suite`, whether as a member or as a truthy option of the test, and a skip or
 * a placeholder called on a test's context inside the test.
 */
import type { Rule } from 'eslint';
import { memberName, testBody, testKind, type Call, type EsNode } from '../syntax.ts';

/** The names that declare a test or a suite. */
const DECLARING = new Set(['test', 'it', 'describe', 'suite']);

/** What each member or option turns a test into. */
const TURNS: Readonly<Record<string, 'focused' | 'skipped'>> = {
  only: 'focused',
  skip: 'skipped',
  todo: 'skipped',
  skipIf: 'skipped',
  runIf: 'skipped',
};

/** What a member read off a declaring name does to its test, or null when it is no such member. */
function declared(callee: EsNode): 'focused' | 'skipped' | null {
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return null;
  return DECLARING.has(callee.object.name) ? (TURNS[memberName(callee) ?? ''] ?? null) : null;
}

/** What one field of a test's options does to it: a truthy focus or skip turns it, `false` or any other field none. */
function fieldTurn(field: EsNode): 'focused' | 'skipped' | null {
  if (field.type !== 'Property' || field.computed) return null;
  const name =
    field.key.type === 'Identifier' ? field.key.name : String(field.key.type === 'Literal' && field.key.value);
  const isOff = field.value.type === 'Literal' && field.value.value === false;
  return isOff ? null : (TURNS[name] ?? null);
}

/** What a focus or a skip in a test's options does to it, or null when the options set none. */
function optioned(call: Call): 'focused' | 'skipped' | null {
  const fields = call.arguments.flatMap((option) => (option.type === 'ObjectExpression' ? option.properties : []));
  return fields.map(fieldTurn).find((turn) => turn !== null) ?? null;
}

/** The name of a test's context, its function's first parameter, or null when it takes none by a plain name. */
function contextName(call: Call): string | null {
  const first = testBody(call)?.params[0];
  return first?.type === 'Identifier' ? first.name : null;
}

/** Whether a callee skips the test it runs in: a skip or a placeholder called on a test's context. */
function skipsContext(callee: EsNode, contexts: readonly (string | null)[]): boolean {
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return false;
  const member = memberName(callee);
  return contexts.includes(callee.object.name) && (member === 'skip' || member === 'todo');
}

/** The rule module. */
export const noSkippedTest: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'No test or suite is focused, skipped, a placeholder or run on a condition.' },
    schema: [],
    messages: {
      focused: 'A focused test turns the rest of the run off: remove only before it is committed.',
      skipped: 'A skipped test passes without running: make it run, or delete it and keep the case as a task.',
    },
  },
  create(context) {
    const contexts: (string | null)[] = [];
    return {
      CallExpression(call): void {
        const turn = declared(call.callee) ?? (testKind(call) === 'none' ? null : optioned(call));
        if (turn !== null || skipsContext(call.callee, contexts)) {
          context.report({ node: call, messageId: turn ?? 'skipped' });
        }
        if (testKind(call) !== 'none') contexts.push(contextName(call));
      },
      'CallExpression:exit'(call: Call): void {
        if (testKind(call) !== 'none') contexts.pop();
      },
    };
  },
};
