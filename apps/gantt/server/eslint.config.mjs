// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * ESLint for the server: the page's type-checked TypeScript, its comment rules and its size limits.
 *
 * @remarks
 * The blocks come from the page's lint folder (`apps/gantt/web/lint/`), so every TypeScript package of the repository
 * holds the same rules; what they hold and why is `.claude/rules/code-documentation.md`. The server writes to stderr
 * only through its log and its error reporter (`interface/log.ts`, `infrastructure/telemetry/`).
 */
import { packageConfig } from '../web/lint/config.ts';
import { shorterFiles } from '../web/lint/size.ts';

export default [
  ...packageConfig(import.meta.dirname),
  {
    files: ['test/**/*.ts'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off', '@typescript-eslint/require-await': 'off' },
  },
  ...shorterFiles(['test/fixtures/**/*.ts', 'test/**/fixtures*.ts'], 'fixture'),
];
