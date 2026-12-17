// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-fixed-delay`: a test file waits for an event or a fake clock, never a fixed time.
 *
 * @remarks
 * A fixed wait (`setTimeout`, `setInterval`, a `sleep` or `delay` helper) makes a test slow when the time is long and
 * flaky when it is short: it hides a race instead of waiting for what the race is about. Await the event, or pass a
 * fake clock or waits through the port. A member named `sleep` of an object is the code under test and is left alone.
 */
import type { Rule } from 'eslint';
import { memberName, type EsNode } from '../syntax.ts';

/** The calls that wait a fixed time. */
const WAITING = new Set(['setTimeout', 'setInterval', 'sleep', 'delay']);

/** The global objects whose timers are the same timers. */
const GLOBALS = new Set(['globalThis', 'window', 'self']);

/** Whether a callee waits a fixed time: a timer or a sleep by its own name, or a timer of a global object. */
function waits(callee: EsNode): boolean {
  if (callee.type === 'Identifier') return WAITING.has(callee.name);
  const isGlobal =
    callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && GLOBALS.has(callee.object.name);
  return isGlobal && /^set(?:Timeout|Interval)$/.test(memberName(callee) ?? '');
}

/** The rule module. */
export const noFixedDelay: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'A test file waits for an event or a fake clock, never a fixed time.' },
    schema: [],
    messages: {
      delay: 'A fixed wait hides a race: await the event, or pass a fake clock or fake waits through the port.',
    },
  },
  create(context) {
    if (!context.filename.endsWith('.test.ts')) return {};
    return {
      CallExpression(call): void {
        if (waits(call.callee)) context.report({ node: call, messageId: 'delay' });
      },
    };
  },
};
