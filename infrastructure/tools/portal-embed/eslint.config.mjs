// @ts-check
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// This config lives outside the package it lints, so plain imports would
// look for the plugins next to this file; they are installed in the package.
const projectRoot = resolve(import.meta.dirname, '../../../supportio-portal/packages/embed');
const require = createRequire(resolve(projectRoot, 'package.json'));
const eslint = require('@eslint/js');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');
const globals = require('globals');
const tseslint = require('typescript-eslint');

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.jest },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: projectRoot,
      },
    },
  },
  {
    rules: {
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
    },
  },
);
