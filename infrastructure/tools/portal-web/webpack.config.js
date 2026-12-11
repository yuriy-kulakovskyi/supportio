// @ts-check
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

const { loadEnv } = require('./load-env');

// This config lives outside the project it builds, so plain requires would
// look for the plugins next to this file; they are installed in the project.
const projectRoot = resolve(__dirname, '../../../supportio-portal/web');
const projectRequire = createRequire(resolve(projectRoot, 'package.json'));
const webpack = projectRequire('webpack');
const HtmlWebpackPlugin = projectRequire('html-webpack-plugin');
const {
  ModuleFederationPlugin,
} = projectRequire('@module-federation/enhanced/webpack');

// Before the config reads process.env (DefinePlugin below).
loadEnv(projectRoot);

const LAYERS = ['app', 'pages', 'widgets', 'features', 'shared'];

/** @type {(env: unknown, argv: { mode?: string }) => import('webpack').Configuration} */
module.exports = (_env, argv) => ({
  context: projectRoot,
  entry: {
    portal: [
      './src/app/tailwind.css',
      'react-toastify/dist/ReactToastify.css',
      './src/index.ts',
    ],
  },
  output: {
    path: resolve(projectRoot, 'dist'),
    filename: '[name].[contenthash].js',
    // The federation runtime loads chunks from here, wherever it is hosted.
    publicPath: 'auto',
    clean: true,
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    alias: Object.fromEntries(
      LAYERS.map((layer) => [`@${layer}`, resolve(projectRoot, 'src', layer)]),
    ),
  },
  resolveLoader: { modules: [resolve(projectRoot, 'node_modules')] },
  module: {
    rules: [
      {
        test: /\.css$/i,
        use: [
          'style-loader',
          'css-loader',
          {
            loader: 'postcss-loader',
            options: {
              postcssOptions: { plugins: { '@tailwindcss/postcss': {} } },
            },
          },
        ],
      },
      {
        test: /\.tsx?$/,
        loader: 'ts-loader',
        exclude: /node_modules/,
        // Types are checked by `typecheck`; the build only strips them.
        options: {
          transpileOnly: true,
          configFile: resolve(projectRoot, 'tsconfig.json'),
        },
      },
    ],
  },
  plugins: [
    new webpack.DefinePlugin({
      __ALT_AUTH_SOFTWARE_ALIAS__: JSON.stringify(
        process.env.ALT_AUTH_SOFTWARE_ALIAS ?? '',
      ),
      __ALT_AUTH_LOGIN_URL__: JSON.stringify(
        process.env.ALT_AUTH_LOGIN_URL ?? '',
      ),
      __ALT_AUTH_DEV_MODE__: JSON.stringify(
        process.env.ALT_AUTH_DEV_MODE === 'true',
      ),
    }),
    // Portal pages share modules through federation. The public widget is a
    // separate build (it must load on third-party sites without this runtime).
    new ModuleFederationPlugin({
      name: 'portal',
      filename: 'remoteEntry.js',
      exposes: {},
      shared: {
        react: { singleton: true, requiredVersion: '^19.0.0' },
        'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
      },
      dts: false,
    }),
    // The page is only a mount point, so it is generated here.
    new HtmlWebpackPlugin({
      title: 'Supportio Portal',
      favicon: resolve(projectRoot, 'favicon.svg'),
      meta: { viewport: 'width=device-width, initial-scale=1' },
      // Browser routes such as /calls must load the entry bundle from the
      // site root instead of resolving it relative to the current route.
      publicPath: '/',
      templateContent: ({ htmlWebpackPlugin }) =>
        `<!doctype html>
          <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>${htmlWebpackPlugin.options.title}</title>
          </head>
          <body>
            <div id="root"></div>
          </body>
          </html>`,
    }),
  ],
  devtool: argv.mode === 'production' ? 'source-map' : 'eval-source-map',
  devServer: {
    // Alt Auth's dev redirect URL for the project.
    port: 3001,
    historyApiFallback: true,
    static: [
      // The @supportio/embed package's build, so the demo page loads it as
      // a site importing it from npm would: `pnpm --filter
      // @supportio/embed build` first.
      {
        directory: resolve(projectRoot, '../packages/embed/dist'),
        publicPath: '/embed-dev',
        watch: true,
        // Test pages on other local ports load it as a module, which a
        // browser only allows with CORS. Dev only; the package is public.
        staticOptions: {
          setHeaders: (response) =>
            response.setHeader('Access-Control-Allow-Origin', '*'),
        },
      },
      // A plain page that embeds the component like a customer's site does.
      {
        directory: resolve(__dirname, 'embed-demo'),
        publicPath: '/embed-demo',
      },
    ],
    // Same origin as the page, so the session cookie is first-party and the
    // API needs no CORS for the portal.
    proxy: [
      {
        // Only /api and /api/…: a bare '/api' prefix would also send the
        // portal's own /api-keys page to the API.
        context: (path) => path === '/api' || path.startsWith('/api/'),
        target: 'http://localhost:3000',
        pathRewrite: { '^/api': '' },
      },
    ],
  },
});
