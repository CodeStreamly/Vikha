// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/layer-names`: the inner layers name no technology, and a port is named by what it provides.
 *
 * @remarks
 * `.claude/rules/naming.md` → By layer. In `domain/` and `application/` (the server's, the page's and the shared
 * domain's `src/domain/`), no declared name carries an infrastructure word: Postgres, Kysely, Hono, Http, Supabase,
 * Sql. In `application/ports.ts` a port is never `…Port` (an `I…` prefix is refused by `naming-convention`).
 */
import type { Rule } from 'eslint';
import type { EsNode } from '../syntax.ts';

/** An infrastructure word as a whole part of a camelCase or PascalCase name. */
const TECHNOLOGY =
  /(?:^|(?<=[a-z0-9]))(?:Postgres|Kysely|Hono|Http|Supabase|Sql)(?=[A-Z0-9_]|$)|^(?:postgres|kysely|hono|http|supabase|sql)(?=[A-Z0-9_]|$)/u;

/** A file of an inner layer. */
const INNER = /[\\/]src[\\/](?:domain|application)[\\/]/u;

/** The ports file of a package. */
const PORTS = /[\\/]src[\\/]application[\\/]ports\.ts$/u;

/** The node kinds that declare a name, with the identifier that holds it. */
const DECLARES = [
  'VariableDeclarator',
  'FunctionDeclaration',
  'ClassDeclaration',
  'TSInterfaceDeclaration',
  'TSTypeAliasDeclaration',
  'TSEnumDeclaration',
];

/** The name a declaration introduces, when it is a plain identifier. */
function declared(node: EsNode): string | null {
  const id: unknown = Reflect.get(node, 'id');
  if (typeof id !== 'object' || id === null) return null;
  const name: unknown = Reflect.get(id, 'name');
  return typeof name === 'string' ? name : null;
}

/** The rule module. */
export const layerNames: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'The inner layers name no technology; a port is named by what it provides.' },
    schema: [],
    messages: {
      technology:
        '{{name}} names a technology in an inner layer: domain/ and application/ say what a thing is, the adapter in ' +
        'infrastructure/ says how (.claude/rules/naming.md → By layer).',
      port: '{{name}} is a port: name it by what it provides, without `Port` (.claude/rules/naming.md → By layer).',
    },
  },
  create(context) {
    if (!INNER.test(context.filename)) return {};
    const isPorts = PORTS.test(context.filename);
    const check = (node: EsNode): void => {
      const name = declared(node);
      if (name === null) return;
      if (TECHNOLOGY.test(name)) context.report({ node, messageId: 'technology', data: { name } });
      if (isPorts && name.endsWith('Port')) context.report({ node, messageId: 'port', data: { name } });
    };
    return Object.fromEntries(DECLARES.map((kind) => [kind, check]));
  },
};
