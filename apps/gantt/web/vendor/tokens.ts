/**
 * The design system's tokens.json compiled to CSS custom properties, laid out as its own tools/tokens-css.js does.
 *
 * @remarks
 * tokens.json is the design system's one source of every value; tokens.css is its compiled twin. In 1797030308-4aa2
 * the published tokens.css lacks 76 of the tokens tokens.json holds (zoom-day … zoom-quarter, icon-xs … icon-xxl,
 * timeline-min and others), so the chart's range never ends and icons draw at their full box. build.mjs writes this
 * file's output to dist/ds/tokens-compiled.css, which index.html loads before ds/tokens.css: the published file still
 * wins where both name a token. Values are only copied from tokens.json, never made here. build.mjs imports this file
 * with Node's own type stripping, so it holds erasable TypeScript only.
 * @knownIssue design - tokens.css as published lacks tokens of tokens.json; this file and its link in index.html go
 * once Design publishes a tokens.css compiled from the whole tokens.json (a thread to Design waits on the owner's OK).
 */

/** One token: its name and its value, or a value per theme. */
interface Token {
  readonly name: string;
  readonly value: string | number | Readonly<Record<string, string>>;
}

/** A family of tokens (spacing, size, …). */
interface TokenFamily {
  readonly tokens: readonly Token[];
}

/** One text style of a type group. */
interface TypeStyle {
  readonly name: string;
  readonly fontSize: string;
  readonly lineHeight: string;
  readonly fontWeight: 400 | 500 | 600 | 700;
}

/** The families written into one `:root` block, in the design system's order. */
const PLAIN = [
  'spacing',
  'radius',
  'border',
  'lineHeight',
  'breakpoint',
  'size',
  'fontSize',
  'fontWeight',
  'layer',
] as const;

/** The parts of tokens.json the compiler reads; a family may be absent. */
export type Tokens = {
  readonly name: string;
  readonly color: { readonly themes: readonly { readonly id: string }[]; readonly tokens: readonly Token[] };
  readonly shadow?: TokenFamily | undefined;
  readonly type: {
    readonly families: Readonly<Record<string, string>>;
    readonly groups: readonly { readonly family: string; readonly styles: readonly TypeStyle[] }[];
  };
} & Readonly<Partial<Record<(typeof PLAIN)[number], TokenFamily | undefined>>>;

/** The weight token a type style's numeric weight reads. */
const WEIGHT = { 400: 'regular', 500: 'medium', 600: 'semibold', 700: 'bold' } as const;

/** A value as CSS: `{name}` is an alias of another token, anything else is written as it is. */
function alias(value: string | undefined): string {
  return value !== undefined && /^\{.+\}$/.test(value) ? `var(--${value.slice(1, -1)})` : String(value);
}

/** A token's value in one theme: its own for that theme, else the first theme's, else its only value. */
function valueIn(token: Token, theme: string, first: string): string {
  const { value } = token;
  return typeof value === 'object' ? alias(value[theme] ?? value[first]) : String(value);
}

/**
 * A token's single value, as CSS.
 *
 * @throws An Error when the token has a value per theme: only colours and shadows may, and they are written per theme.
 */
function single(token: Token): string {
  const { value } = token;
  if (typeof value === 'object') throw new Error(`tokens.json: ${token.name} has a value per theme outside a theme`);
  return String(value);
}

/** One block per theme: the semantic colours and the shadows, each for that theme (the first theme is the default). */
function themeBlocks(tokens: Tokens): string[] {
  const { themes } = tokens.color;
  const first = themes[0]?.id ?? '';
  const semantic = tokens.color.tokens.filter((c) => typeof c.value === 'object');
  const shadows = tokens.shadow?.tokens ?? [];
  return themes.flatMap((theme, i) => [
    i === 0 ? `:root, [data-theme="${theme.id}"] {` : `[data-theme="${theme.id}"] {`,
    ...semantic.map((c) => `  --${c.name}: ${valueIn(c, theme.id, first)};`),
    ...shadows.map(
      (s) => `  --${s.name}: ${typeof s.value === 'object' ? String(s.value[theme.id]) : String(s.value)};`,
    ),
    `  color-scheme: ${theme.id};`,
    '}',
  ]);
}

/** The text styles as classes, each reading its family and weight tokens. */
function typeClasses(tokens: Tokens): string[] {
  return tokens.type.groups.flatMap((g) =>
    g.styles.map(
      (s) =>
        `.${s.name} { font-family: var(--font-${g.family}); font-size: ${s.fontSize}; line-height: ${s.lineHeight}; ` +
        `font-weight: var(--fw-${WEIGHT[s.fontWeight]}); }`,
    ),
  );
}

/** The whole of tokens.json as the CSS text the design system's tools/tokens-css.js writes from it. */
export function tokensCss(tokens: Tokens): string {
  const primitive = tokens.color.tokens.filter((c) => typeof c.value !== 'object');
  return [
    `/* ${tokens.name} — compiled from tokens.json */`,
    ':root {',
    ...primitive.map((c) => `  --${c.name}: ${single(c)};`),
    '}',
    ...themeBlocks(tokens),
    ':root {',
    ...PLAIN.flatMap((family) => (tokens[family]?.tokens ?? []).map((x) => `  --${x.name}: ${single(x)};`)),
    ...Object.entries(tokens.type.families).map(([k, v]) => `  --font-${k}: ${v};`),
    '}',
    ...typeClasses(tokens),
    '',
  ].join('\n');
}
