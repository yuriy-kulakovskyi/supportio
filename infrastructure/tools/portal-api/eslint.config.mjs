// @ts-check
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// This config lives outside the project it lints, so plain imports would look
// for the plugins next to this file; they are installed in the project.
const projectRoot = resolve(import.meta.dirname, '../../../supportio-portal/api');
const require = createRequire(resolve(projectRoot, 'package.json'));
const eslint = require('@eslint/js');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');
const globals = require('globals');
const tseslint = require('typescript-eslint');

export default tseslint.config(
  {
    ignores: ['**/eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: projectRoot,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      "prettier/prettier": ["error", { endOfLine: "auto" }],
    },
  },
);
