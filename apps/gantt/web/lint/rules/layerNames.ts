// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/layer-names`: the inner layers name no technology, and a port is named by what it provides.
 *
 * @remarks
 * `.claude/rules/naming.md` → By layer. In `domain/` and `application/` (the server's and the page's) and in the
 * shared domain (`packages/domain/src/`), no declared name carries an infrastructure word: Postgres, Kysely, Hono,
 * Http, Supabase, Sql. Nor does a declared name, a field, a parameter or a class property name an outside service
 * Vikha has a connector for (`architecture.md` → Connectors): the core speaks Vikha's words, the adapter the
 * service's. In `application/ports.ts` a port is never `…Port` (an `I…` prefix is refused by `naming-convention`).
 */
import type { Rule } from 'eslint';
import type { EsNode } from '../syntax.ts';

/** An infrastructure word as a whole part of a camelCase or PascalCase name. */
const TECHNOLOGY =
  /(?:^|(?<=[a-z0-9]))(?:Postgres|Kysely|Hono|Http|Supabase|Sql)(?=[A-Z0-9_]|$)|^(?:postgres|kysely|hono|http|supabase|sql)(?=[A-Z0-9_]|$)/u;

/** The outside services Vikha has a connector for, as the lower-case words of a name. */
const SERVICES = new Set([
  'jira',
  'clickup',
  'confluence',
  'atlassian',
  'fireflies',
  'google',
  'nbu',
  'anthropic',
  'claude',
  'openai',
  'chatgpt',
]);

/** Where a camelCase, PascalCase, snake_case or UPPER_SNAKE name splits into words; an acronym stays one word. */
const WORD_BREAK = /_|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/u;

/** A file of an inner layer: an app's domain or application, or the shared domain. */
const INNER = /[\\/]src[\\/](?:domain|application)[\\/]|(?:^|[\\/])packages[\\/]domain[\\/]src[\\/]/u;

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

/** The node kinds that name a member or a parameter, with the key or identifier that holds the name. */
const MEMBERS = ['TSPropertySignature', 'PropertyDefinition', 'TSParameterProperty'];

/** The name an identifier-like node holds, when it holds one. */
function nameOf(node: unknown): string | null {
  if (typeof node !== 'object' || node === null) return null;
  const name: unknown = Reflect.get(node, 'name');
  return typeof name === 'string' ? name : null;
}

/** The name a declaration introduces, when it is a plain identifier. */
function declared(node: EsNode): string | null {
  return nameOf(Reflect.get(node, 'id'));
}

/** Whether a name names an outside service: one of its words is a service, or it spells one across words. */
function namesService(name: string): boolean {
  const words = name.split(WORD_BREAK).map((word) => word.toLowerCase());
  const joined = words.join('');
  return (
    words.some((word) => SERVICES.has(word)) ||
    joined.includes('openai') ||
    joined.includes('chatgpt') ||
    joined.includes('clickup')
  );
}

/** The parameters of a function node, as declared: every function node holds them as an array, flattened here. */
function parameters(node: EsNode): readonly unknown[] {
  const params: unknown = Reflect.get(node, 'params');
  return [params].flat();
}

/** The rule module. */
export const layerNames: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'The inner layers name no technology; a port is named by what it provides.' },
    schema: [],
    messages: {
      service:
        "{{name}} names an outside service in the core: domain/ and application/ speak Vikha's words, the " +
        "connector in infrastructure/ speaks the service's (.claude/rules/architecture.md → Connectors).",
      technology:
        '{{name}} names a technology in an inner layer: domain/ and application/ say what a thing is, the adapter in ' +
        'infrastructure/ says how (.claude/rules/naming.md → By layer).',
      port: '{{name}} is a port: name it by what it provides, without `Port` (.claude/rules/naming.md → By layer).',
    },
  },
  create(context) {
    if (!INNER.test(context.filename)) return {};
    const isPorts = PORTS.test(context.filename);
    const service = (node: EsNode, name: string | null): void => {
      if (name !== null && namesService(name)) context.report({ node, messageId: 'service', data: { name } });
    };
    const check = (node: EsNode): void => {
      const name = declared(node);
      service(node, name);
      if (name === null) return;
      if (TECHNOLOGY.test(name)) context.report({ node, messageId: 'technology', data: { name } });
      if (isPorts && name.endsWith('Port')) context.report({ node, messageId: 'port', data: { name } });
    };
    const member = (node: EsNode): void => {
      service(node, nameOf(Reflect.get(node, 'key')) ?? nameOf(Reflect.get(node, 'parameter')));
    };
    const signature = (node: EsNode): void => {
      for (const param of parameters(node)) service(node, nameOf(param));
    };
    return {
      ...Object.fromEntries(DECLARES.map((kind) => [kind, check])),
      ...Object.fromEntries(MEMBERS.map((kind) => [kind, member])),
      FunctionDeclaration: (node: EsNode) => {
        check(node);
        signature(node);
      },
      FunctionExpression: signature,
      ArrowFunctionExpression: signature,
      TSMethodSignature: signature,
    };
  },
};
