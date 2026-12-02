import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * Flat ESLint config (ESLint 10 / typescript-eslint 8).
 *
 * Replaces the removed `.eslintrc` + `--ext` setup. Lints the library source
 * (TS/TSX) with the TypeScript parser and the recommended JS + TS + React-hooks
 * rule sets. The `lint` script is `eslint .` (no `--ext` — flat config targets
 * files via the `files` globs below).
 */
export default tseslint.config(
  // Global ignores — build output, deps, generated and non-source trees.
  {
    ignores: [
      'dist/**',
      'storybook-static/**',
      'node_modules/**',
      'coverage/**',
      'aidlc-docs/**',
      'design-system/**',
      '.agents/**',
      'scripts/**',
      '**/*.d.ts',
      // Generated icon-name union (committed, machine-generated).
      'src/components/atoms/Icon/iconNames.ts',
    ],
  },

  // Base JS recommended rules.
  js.configs.recommended,

  // TypeScript recommended rules (non-type-checked: fast, no project service
  // needed, lints every file regardless of tsconfig include globs).
  ...tseslint.configs.recommended,

  // React Hooks rules for component files.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // eslint-plugin-react-hooks v7 ships the experimental "React Compiler"
      // rule set, which is far stricter than the patterns this library was
      // written against (e.g. latest-value refs assigned during render). These
      // flag working, tested code as errors. Surface them as warnings so the
      // advice is visible without blocking `npm run lint`; revisit as a
      // dedicated hooks-hardening pass rather than an unrelated mass refactor.
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      // Dependency-array hints are advisory, not correctness errors.
      'react-hooks/exhaustive-deps': 'warn',
    },
  },

  // Storybook stories legitimately call hooks inside `render` functions, which
  // the rules-of-hooks rule cannot distinguish from a misuse. Scope it off for
  // stories only (component/source files keep it as an error).
  {
    files: ['**/*.stories.{ts,tsx}'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  },

  // Project-wide rule tuning for a component library.
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
    rules: {
      // Allow intentionally-unused args when prefixed with `_` and unused
      // caught errors (several catch blocks intentionally ignore the error).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrors: 'none',
        },
      ],
    },
  },

  // Test and story files: relax rules that are noise in test/demo code.
  {
    files: ['**/*.test.{ts,tsx}', '**/*.stories.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
