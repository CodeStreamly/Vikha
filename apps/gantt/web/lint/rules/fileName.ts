// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/file-name`: a TypeScript file is named in camelCase after what it holds, a test `<file>.test.ts`.
 *
 * @remarks
 * `.claude/rules/naming.md` → Files: `money.ts`, `timeOff.ts`, `updaterClient.ts`; a module that holds one export may
 * carry its name in PascalCase. A declaration file (`.d.ts`) and a tool's config (`vitest.config.ts`) keep their
 * suffix. No dash, no underscore, no dot inside the name.
 */
import path from 'node:path';
import type { Rule } from 'eslint';

/** A name in camelCase or PascalCase, with an allowed suffix before `.ts` or `.mts`. */
const FILE = /^[A-Za-z][A-Za-z0-9]*(?:\.(?:test|d|config))?\.m?ts$/u;

/** The rule module. */
export const fileName: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'A TypeScript file is named in camelCase after what it holds.' },
    schema: [],
    messages: {
      name:
        '{{name}} is no file name of ours: camelCase after what the file holds (`timeOff.ts`), a test ' +
        '`<file>.test.ts` (.claude/rules/naming.md → Files).',
    },
  },
  create(context) {
    return {
      Program(node) {
        const name = path.basename(context.filename);
        if (!FILE.test(name)) context.report({ node, messageId: 'name', data: { name } });
      },
    };
  },
};
