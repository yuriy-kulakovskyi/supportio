// @ts-check
const { resolve } = require("node:path");

const projectRoot = resolve(__dirname, "../../../supportio-portal/web");

// The major version is in the URL (/widget/v1/widget.js), so embeds keep
// working across breaking changes: a new major gets a new path.
const WIDGET_VERSION = "v1";

/** @type {(env: unknown, argv: { mode?: string }) => import('webpack').Configuration} */
module.exports = (_env, argv) => ({
  context: projectRoot,
  entry: "./src/widget/index.ts",
  target: ["web", "es2020"],
  output: {
    path: resolve(projectRoot, "widget-dist", WIDGET_VERSION),
    filename: "widget.js",
    clean: true,
  },
  resolve: {
    extensions: [".ts", ".js"],
    alias: {
      "@shared": resolve(projectRoot, "src/shared"),
    },
  },
  resolveLoader: { modules: [resolve(projectRoot, "node_modules")] },
  module: {
    rules: [
      {
        test: /\.ts$/,
        loader: "ts-loader",
        exclude: /node_modules/,
        options: {
          transpileOnly: true,
          configFile: resolve(projectRoot, "tsconfig.json"),
        },
      },
    ],
  },
  mode: argv.mode ?? "production",
  devtool: argv.mode === "production" ? false : "eval-source-map",
});
