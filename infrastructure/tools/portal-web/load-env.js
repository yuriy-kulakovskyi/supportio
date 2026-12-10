// @ts-check
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

// Loads the web project's .env.local, then .env, into process.env before a
// build. Variables already set (shell, CI) win, and so does .env.local over
// .env. Whatever the config passes to DefinePlugin ends up in the public
// bundle, so only values safe to publish may be read from here.
/** @param {string} projectRoot */
function loadEnv(projectRoot) {
  // Installed in the project, not next to this file.
  const projectRequire = createRequire(resolve(projectRoot, 'package.json'));
  /** @type {typeof import('dotenv')} */
  const dotenv = projectRequire('dotenv');
  dotenv.config({
    path: ['.env.local', '.env'].map((file) => resolve(projectRoot, file)),
    quiet: true,
  });
}

module.exports = { loadEnv };
