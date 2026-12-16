// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * ESLint for the plugin's hooks module: the page's type-checked TypeScript, its source comment rules, naming rules and size limits.
 *
 * @remarks
 * The blocks and the ESLint packages come from the page (`apps/gantt/web/lint/docs.ts`); stage `plugin` of
 * `scripts/quality.sh` runs the page's ESLint here. This file itself gets the comment rules only.
 */
import { configDocs, sourceDocs, typeChecked } from '../../apps/gantt/web/lint/docs.ts';
import { naming } from '../../apps/gantt/web/lint/naming.ts';
import { codeSize } from '../../apps/gantt/web/lint/size.ts';

export default [
  { ignores: ['vendor/'] },
  ...typeChecked(import.meta.dirname),
  ...sourceDocs(['hooks/**/*.ts']),
  ...naming(['hooks/**/*.ts']),
  ...configDocs(['*.mjs']),
  ...codeSize(['hooks/**/*.ts', '*.mjs']),
];
