// @ts-check
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Spec section 3, rule 1: features import another feature only through its index.ts. */
const FEATURE_BOUNDARY = {
  regex: String.raw`^\.\./(?!\.\.)[^/]+/(?!index\.js$).+`,
  message: "Import another feature through its public index.ts, e.g. '../posts/index.js'.",
};

/** Spec section 3, rule 2: core/ never depends on features/. */
const CORE_ISOLATION = {
  regex: String.raw`(^|/)features(/|$)`,
  message: 'core/ must stay feature-agnostic; move shared code into core/ instead.',
};

export default defineConfig(
  {
    ignores: [
      '**/node_modules/',
      '**/dist/',
      '**/coverage/',
      'apps/api/src/generated/',
      'apps/api/uploads/',
      'apps/api/prisma/migrations/',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ['apps/api/src/features/*/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [FEATURE_BOUNDARY] }] },
  },
  {
    files: ['apps/api/src/core/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [CORE_ISOLATION] }] },
  },
  prettier,
);
