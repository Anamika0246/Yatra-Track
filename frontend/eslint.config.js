// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    rules: {
      // `eslint-plugin-import` can mis-parse TS/TSX modules under some ESLint/TS parser combos.
      // This keeps lint usable without affecting runtime behavior.
      'import/namespace': 'off',
    },
  },
  {
    ignores: ["dist/*"],
  }
]);
