// @ts-check
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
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

/**
 * The same rules for apps/web, where `@/` is `src/`. A feature is reached only through its
 * index (`@/features/<name>`); inside a feature, imports stay relative and never climb out.
 */
const WEB_FEATURE_INDEX_ONLY = {
  regex: String.raw`^@/features/[^/]+/.+`,
  message: "Import a feature through its index, e.g. '@/features/posts'.",
};
const WEB_LEAVE_FEATURE_FROM_SUBFOLDER = {
  regex: String.raw`^\.\./\.\./`,
  message: "Import outside this feature through '@/…' instead of '../../'.",
};
const WEB_LEAVE_FEATURE_FROM_ROOT = {
  regex: String.raw`^\.\./`,
  message: "Import outside this feature through '@/…' instead of '../'.",
};
/** shared/ is feature-agnostic and never depends on features/ or app/. */
const WEB_SHARED_ISOLATION = {
  regex: String.raw`(^|/)(features|app)(/|$)`,
  message: 'shared/ must stay feature-agnostic; move shared code into shared/ instead.',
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
      'e2e/test-results/',
      'e2e/playwright-report/',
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
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['apps/web/vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/src/features/*/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [WEB_FEATURE_INDEX_ONLY, WEB_LEAVE_FEATURE_FROM_ROOT] },
      ],
    },
  },
  {
    files: ['apps/web/src/features/*/*/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [WEB_FEATURE_INDEX_ONLY, WEB_LEAVE_FEATURE_FROM_SUBFOLDER] },
      ],
    },
  },
  {
    files: ['apps/web/src/app/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [WEB_FEATURE_INDEX_ONLY] }] },
  },
  {
    files: ['apps/web/src/shared/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [WEB_SHARED_ISOLATION] }] },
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
