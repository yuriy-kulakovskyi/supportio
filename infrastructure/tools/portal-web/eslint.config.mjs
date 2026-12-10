// @ts-check
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// This config lives outside the project it lints, so plain imports would look
// for the plugins next to this file; they are installed in the project.
const projectRoot = resolve(import.meta.dirname, '../../../supportio-portal/web');
const require = createRequire(resolve(projectRoot, 'package.json'));
const eslint = require('@eslint/js');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');
const reactHooks = require('eslint-plugin-react-hooks');
const globals = require('globals');
const tseslint = require('typescript-eslint');

// Feature-Sliced Design: a layer may import only from the layers below it.
const LAYERS = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'];
const layerBoundaries = LAYERS.map((layer, index) => ({
  files: [`src/${layer}/**/*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: LAYERS.slice(0, index).map((higher) => ({
          group: [`@${higher}/*`],
          message: `"${layer}" may not import from the higher layer "${higher}".`,
        })),
      },
    ],
  },
}));

// The widget entry runs on customers' sites and may use only `shared`, so no
// portal code (React, federation) can reach its bundle.
const widgetBoundary = {
  files: ['src/widget/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: LAYERS.filter((layer) => layer !== 'shared').map((layer) => ({
          group: [`@${layer}/*`],
          message: `The widget may import only from "shared", not "${layer}".`,
        })),
      },
    ],
  },
};

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat.recommended,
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
  ...layerBoundaries,
  widgetBoundary,
);
