/**
 * @fileoverview ESLint 9 flat config: Google TypeScript Style Guide, Tailwind
 * CSS v4, React, accessibility (WCAG 2.2 AA via jsx-a11y strict) and i18n.
 *
 * Every rule is an error and the gate runs with --max-warnings=0. Day-1
 * violations in existing files live in eslint-suppressions.json, which may
 * only shrink. New files get no suppressions and no legacy allowances.
 * Never weaken a rule here to make a change pass: see AGENTS.md.
 */

import {readFileSync} from 'node:fs';
import js from '@eslint/js';
import {defineConfig, globalIgnores} from 'eslint/config';
import prettierConfig from 'eslint-config-prettier';
import betterTailwind from 'eslint-plugin-better-tailwindcss';
import i18next from 'eslint-plugin-i18next';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import {triviumTs} from './scripts/standards/eslint/trivium-ts.mjs';
import {triviumUi} from './scripts/standards/eslint/trivium-ui.mjs';

/**
 * @param {string} path
 * @return {unknown}
 */
const readJson = path =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const legacyUiFiles = /** @type {{files: string[]}} */ (
  readJson('./scripts/standards/ui/legacy-ui-files.json')
).files;
const legacyClasses = /** @type {{classes: string[]}} */ (
  readJson('./scripts/standards/ui/legacy-classes.json')
).classes;
const styleVarNames = Object.keys(
  /** @type {{vars: Record<string, string>}} */ (
    readJson('./src/renderer/ui/style-vars.json')
  ).vars,
);

/** @param {string} text */
const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const TS_FILES = ['**/*.ts', '**/*.tsx'];
const JS_FILES = ['**/*.mjs', '**/*.js', '**/*.cjs'];
const RENDERER_FILES = ['src/renderer/**/*.ts', 'src/renderer/**/*.tsx'];
const TAILWIND_ENTRY = 'src/renderer/styles/tailwind.css';

/** Variables a class may read as `(--name)`: runtime registry only. */
const unregisteredVar = `\\(--(?!(?:${styleVarNames
  .map(name => escapeRegex(name.slice(2)))
  .join('|')})\\))[\\w-]+\\)`;

/** Google TypeScript Style Guide naming. */
const NAMING = [
  {
    selector: 'default',
    format: ['camelCase'],
    leadingUnderscore: 'allow',
    trailingUnderscore: 'forbid',
  },
  {selector: 'import', format: ['camelCase', 'PascalCase']},
  {
    selector: 'variable',
    // PascalCase for React components bound with const.
    format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
    leadingUnderscore: 'allow',
  },
  {selector: 'function', format: ['camelCase', 'PascalCase']},
  {
    selector: 'parameter',
    format: ['camelCase', 'PascalCase'],
    leadingUnderscore: 'allow',
  },
  {selector: 'typeLike', format: ['PascalCase']},
  {
    selector: 'interface',
    format: ['PascalCase'],
    custom: {regex: '^I[A-Z]', match: false},
  },
  {selector: 'enumMember', format: ['UPPER_CASE']},
  {
    selector: ['classProperty'],
    modifiers: ['static', 'readonly'],
    format: ['UPPER_CASE', 'camelCase'],
  },
  {
    selector: [
      'objectLiteralProperty',
      'typeProperty',
      'objectLiteralMethod',
      'typeMethod',
      'classProperty',
      'classMethod',
      'accessor',
    ],
    format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
    leadingUnderscore: 'allow',
  },
  {
    // Keys that need quotes (CSS variables, HTTP headers, file names) are data.
    selector: [
      'objectLiteralProperty',
      'typeProperty',
      'objectLiteralMethod',
      'typeMethod',
    ],
    modifiers: ['requiresQuotes'],
    format: null,
  },
  {selector: ['typeParameter'], format: ['PascalCase']},
];

const configs = [
  globalIgnores([
    'node_modules/',
    'dist/',
    'release/',
    'docs/',
    '.husky/',
    '.claude/',
    'src/renderer/styles/',
  ]),
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },

  // ---- Everything -----------------------------------------------------------
  {
    files: [...TS_FILES, ...JS_FILES],
    extends: [js.configs.recommended],
    plugins: {'trivium-ts': triviumTs},
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {...globals.node},
    },
    rules: {
      'eqeqeq': ['error', 'always', {null: 'ignore'}],
      'no-var': 'error',
      'prefer-const': 'error',
      'one-var': ['error', 'never'],
      'no-new-wrappers': 'error',
      'no-debugger': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-restricted-globals': ['error', 'event', 'name', 'length'],
      'trivium-ts/require-disable-reason': 'error',
    },
  },

  // ---- TypeScript: Google TS Style Guide -------------------------------------
  {
    files: TS_FILES,
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: [
          './tsconfig.renderer.json',
          './tsconfig.main.json',
          './tsconfig.preload.json',
          './tsconfig.shared.json',
          './tsconfig.tools.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/naming-convention': ['error', ...NAMING],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'error',
      '@typescript-eslint/no-unsafe-enum-assignment': 'error',
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-declaration-merging': 'error',
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',
      '@typescript-eslint/no-unsafe-function-type': 'error',
      '@typescript-eslint/no-unsafe-unary-minus': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': true,
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
          'minimumDescriptionLength': 10,
        },
      ],
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/array-type': ['error', {default: 'array-simple'}],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {prefer: 'type-imports', fixStyle: 'separate-type-imports'},
      ],
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        {considerDefaultExhaustiveForUnions: true},
      ],
      '@typescript-eslint/no-namespace': 'error',
      '@typescript-eslint/prefer-namespace-keyword': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {argsIgnorePattern: '^_', varsIgnorePattern: '^_'},
      ],
      'no-unused-vars': 'off',
      'no-throw-literal': 'off',
      'trivium-ts/no-double-assertion': 'error',
      'trivium-ts/module-boundaries': 'error',
    },
  },
  {
    // Business modules: named exports only.
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: [
      'src/renderer/assets.d.ts',
      'src/shared/locales/*.ts',
      'src/main/child-permissions.ts',
    ],
    rules: {'trivium-ts/no-default-export': 'error'},
  },
  {
    files: ['src/renderer/**/*.ts', 'src/renderer/**/*.tsx'],
    languageOptions: {globals: {...globals.browser}},
  },

  // ---- Renderer UI: React, a11y, Tailwind v4, i18n --------------------------
  {
    files: RENDERER_FILES,
    extends: [
      react.configs.flat.recommended,
      react.configs.flat['jsx-runtime'],
      reactHooks.configs.flat.recommended,
      jsxA11y.flatConfigs.strict,
    ],
    plugins: {
      'better-tailwindcss': betterTailwind,
      'i18next': i18next,
      'trivium-ui': triviumUi,
    },
    settings: {
      'react': {version: '19.3'},
      'better-tailwindcss': {entryPoint: TAILWIND_ENTRY},
    },
    rules: {
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/incompatible-library': 'error',
      'react-hooks/unsupported-syntax': 'error',
      'react/prop-types': 'off',
      'react/jsx-no-useless-fragment': 'error',
      'react/no-danger': 'error',
      'react/button-has-type': 'error',
      'react/no-array-index-key': 'error',
      'react/forbid-dom-props': 'off',

      'better-tailwindcss/no-unknown-classes': 'error',
      'better-tailwindcss/no-conflicting-classes': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-deprecated-classes': 'error',
      'better-tailwindcss/enforce-canonical-classes': 'error',
      'better-tailwindcss/enforce-shorthand-classes': 'error',
      'better-tailwindcss/enforce-consistent-class-order': [
        'error',
        {order: 'official'},
      ],
      'better-tailwindcss/enforce-consistent-variable-syntax': 'error',
      'better-tailwindcss/enforce-consistent-important-position': 'error',
      'better-tailwindcss/no-unnecessary-whitespace': 'error',
      'better-tailwindcss/no-concatenated-classes': 'error',
      'better-tailwindcss/no-restricted-classes': [
        'error',
        {
          restrict: [
            {
              pattern: '\\[',
              message:
                'Arbitrary values/variants are banned: add a design token instead.',
            },
            {
              pattern: '(?:^|:)!|!$',
              message: 'The ! (important) modifier is banned.',
            },
            {
              pattern: '^(?:[\\w-]+:)*-?z-\\d',
              message:
                'Bare z-index numbers are banned: use a z-<name> token utility (design/tokens/component.tokens.json).',
            },
            {
              pattern: '(?:^|:)dark:',
              message:
                'dark: is banned: themes switch through [data-theme] tokens.',
            },
            {
              pattern: unregisteredVar,
              message:
                '"$0" reads a CSS variable that is not registered in src/renderer/ui/style-vars.json.',
            },
            {
              pattern:
                '^(?!(?:[\\w-]+:)*motion-safe:)(?:[\\w-]+:)*(?:animate-[\\w-]+|transition(?:-[\\w-]+)?)$',
              message:
                'Motion must be opt-in: prefix animations and transitions with motion-safe: (WCAG 2.3.3).',
            },
          ],
        },
      ],

      'i18next/no-literal-string': [
        'error',
        {
          'mode': 'jsx-only',
          'jsx-attributes': {
            include: [
              'title',
              'alt',
              'placeholder',
              'label',
              'aria-label',
              'aria-description',
              'aria-placeholder',
              'aria-roledescription',
              'aria-valuetext',
            ],
          },
          'callees': {exclude: ['t', 'tx']},
        },
      ],

      'trivium-ui/no-inline-style': 'error',
      'trivium-ui/no-style-mutation': 'error',
      'trivium-ui/no-color-literal': 'error',
      'trivium-ui/portal-root': 'error',
      'trivium-ui/no-class-merge-libs': 'error',
    },
  },
  {
    // Day-1 files may keep using the classes legacy.css defines; new files
    // may not (no-unknown-classes is strict for them).
    files: legacyUiFiles,
    rules: {
      'better-tailwindcss/no-unknown-classes': [
        'error',
        {ignore: legacyClasses.map(name => `^${escapeRegex(name)}$`)},
      ],
    },
  },
  {
    // The sanctioned style writer, and generated tokens.
    files: ['src/renderer/ui/style-vars.ts'],
    rules: {'trivium-ui/no-style-mutation': 'off'},
  },

  // ---- Plain JavaScript (.mjs scripts): no type information ------------------
  {
    files: JS_FILES,
    extends: [tseslint.configs.disableTypeChecked],
  },

  // Formatting belongs to Prettier; curly stays (`all` is Prettier-safe).
  prettierConfig,
  {
    files: [...TS_FILES, ...JS_FILES],
    rules: {curly: ['error', 'all']},
  },
];

export default defineConfig(
  /** @type {Parameters<typeof defineConfig>[number]} */ (configs),
);
