// ESLint, as strict as typescript-eslint gets (strictTypeChecked + stylisticTypeChecked), plus the page's own rule:
// it draws nothing of its own. Only presentation/ may create elements, and only the design system's GanttApp.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const drawsNothing = {
  selector: "CallExpression[callee.property.name='createElement']",
  message: 'The page draws nothing of its own: every element comes from the design system (presentation/ganttPage.ts).',
};
const noDom = {
  selector: "MemberExpression[object.name='document']",
  message: 'The DOM is reached only in presentation/.',
};

export default tseslint.config(
  { ignores: ['dist/', 'build.mjs', 'eslint.config.mjs', '.dependency-cruiser.cjs'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-restricted-syntax': ['error', drawsNothing, noDom],
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'The network is reached only in infrastructure/ (main.ts passes fetch in).' },
      ],
      eqeqeq: 'error',
      'no-console': 'error',
      // `const { dark: _derived, ...rest } = x` drops a field on purpose; every other unused name stays an error.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/presentation/**/*.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // The chart library's build entry is plain JavaScript (its types: vendor/echarts.d.mts): no type-aware rules.
    files: ['vendor/**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ['test/**/*.ts'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off', '@typescript-eslint/require-await': 'off' },
  },
);
