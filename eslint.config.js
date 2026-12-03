import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ['packages/kit/theme.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    // the theme script of the screen kit is a classic browser script, put inline in the head of a page
    files: ['packages/kit/theme.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser } },
  },
);
