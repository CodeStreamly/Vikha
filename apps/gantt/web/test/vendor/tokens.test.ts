/**
 * The design system's tokens.json compiles to the CSS its own tools/tokens-css.js writes, so no token is missing.
 *
 * @remarks
 * The published tokens.css of 1797030308-4aa2 lacks the zoom and icon sizes; without `--zoom-week` the chart's range
 * never ends. The tokens here are invented, one of each kind the compiler handles.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tokensCss } from '../../vendor/tokens.ts';
import type { Tokens } from '../../vendor/tokens.ts';

function makeTokens(overrides: Partial<Tokens> = {}): Tokens {
  return {
    name: 'Acme',
    color: {
      themes: [{ id: 'light' }, { id: 'dark' }],
      tokens: [
        { name: 'stone-0', value: '#ffffff' },
        { name: 'bg', value: { light: '{stone-0}', dark: '#111111' } },
        { name: 'ink', value: { light: '#222222' } },
      ],
    },
    shadow: { tokens: [{ name: 'halo', value: { light: '0 1px red', dark: '0 2px red' } }] },
    spacing: { tokens: [{ name: 'sp-4', value: '4px' }] },
    size: {
      tokens: [
        { name: 'zoom-week', value: '15px' },
        { name: 'dash-plan', value: '5 4' },
      ],
    },
    fontWeight: { tokens: [{ name: 'fw-medium', value: 500 }] },
    type: {
      families: { sans: '"IBM Plex Sans", sans-serif' },
      groups: [
        { family: 'sans', styles: [{ name: 't-label', fontSize: '13px', lineHeight: '18px', fontWeight: 500 }] },
      ],
    },
    ...overrides,
  };
}

void test('every token of tokens.json is written, per theme where it has one value per theme', () => {
  assert.equal(tokensCss(makeTokens()), COMPILED);
});

void test('a token outside the colours and shadows with a value per theme is refused, naming it', () => {
  const size = { tokens: [{ name: 'zoom-day', value: { light: '32px' } }] };
  assert.throws(() => tokensCss(makeTokens({ size })), /tokens\.json: zoom-day has a value per theme/);
});

const COMPILED = [
  '/* Acme — compiled from tokens.json */',
  ':root {',
  '  --stone-0: #ffffff;',
  '}',
  ':root, [data-theme="light"] {',
  '  --bg: var(--stone-0);',
  '  --ink: #222222;',
  '  --halo: 0 1px red;',
  '  color-scheme: light;',
  '}',
  '[data-theme="dark"] {',
  '  --bg: #111111;',
  '  --ink: #222222;',
  '  --halo: 0 2px red;',
  '  color-scheme: dark;',
  '}',
  ':root {',
  '  --sp-4: 4px;',
  '  --zoom-week: 15px;',
  '  --dash-plan: 5 4;',
  '  --fw-medium: 500;',
  '  --font-sans: "IBM Plex Sans", sans-serif;',
  '}',
  '.t-label { font-family: var(--font-sans); font-size: 13px; line-height: 18px; font-weight: var(--fw-medium); }',
  '',
].join('\n');

void test('a colour with no value for a later theme takes the first theme value, alias included', () => {
  const color = { themes: [{ id: 'light' }, { id: 'dark' }], tokens: [{ name: 'line', value: { light: '{ink}' } }] };
  assert.equal(
    tokensCss(makeTokens({ color }))
      .split('\n')
      .filter((l) => l === '  --line: var(--ink);').length,
    2,
  );
});

void test('a spacing token with a value per theme is refused, naming it', () => {
  const spacing = { tokens: [{ name: 'sp-8', value: { dark: '8px' } }] };
  assert.throws(() => tokensCss(makeTokens({ spacing })), /tokens\.json: sp-8 has a value per theme/);
});

void test('a shadow with one value for every theme is written as it is in each theme', () => {
  const css = tokensCss(makeTokens({ shadow: { tokens: [{ name: 'lift', value: '0 4px black' }] } }));
  assert.equal(css.split('\n').filter((line) => line === '  --lift: 0 4px black;').length, 2);
});

void test('a missing family writes nothing for it', () => {
  const css = tokensCss(makeTokens({ shadow: undefined, spacing: undefined, size: undefined }));
  assert.equal(css.includes('--sp-4'), false);
  assert.equal(css.includes('--halo'), false);
  assert.equal(css.includes('--zoom-week'), false);
  assert.equal(css.includes('--fw-medium: 500;'), true);
});
