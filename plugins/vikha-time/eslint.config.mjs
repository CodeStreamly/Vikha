/**
 * ESLint for the plugin's hooks module: the page's type-checked TypeScript and its source comment rules.
 *
 * @remarks
 * The blocks and the ESLint packages come from the page (`apps/gantt/web/lint/docs.ts`); stage `plugin` of
 * `scripts/quality.sh` runs the page's ESLint here. This file itself gets the comment rules only.
 */
import { configDocs, sourceDocs, typeChecked } from '../../apps/gantt/web/lint/docs.ts';

export default [
  { ignores: ['vendor/'] },
  ...typeChecked(import.meta.dirname),
  ...sourceDocs(['hooks/**/*.ts']),
  ...configDocs(['*.mjs']),
];
