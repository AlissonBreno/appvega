import baseConfig from '@vega/config/eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  ...baseConfig,
  ...tseslint.configs.recommended,
  { files: ['**/*.{ts,tsx}'], ...react.configs.flat.recommended },
  { files: ['**/*.{ts,tsx}'], ...react.configs.flat['jsx-runtime'] },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/no-danger': 'error',
      'react/prop-types': 'off',
    },
  },
  // `recommended` do react-hooks 7 já inclui as regras do React Compiler.
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node } },
  },
  {
    files: ['public/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser } },
  },
);
