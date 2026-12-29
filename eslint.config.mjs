import domenicConfig from "@domenic/eslint-config";
import domenicStylisticConfig from "@domenic/eslint-config/stylistic";
import globals from "globals";

export default [
  {
    ignores: ["coverage/"],
  },
  ...domenicConfig,
  ...domenicStylisticConfig,
  {
    rules: {
      "require-unicode-regexp": ["error", { requireFlag: "v" }],
    },
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: globals.node,
    },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: {
      globals: globals.nodeBuiltin,
    },
  },
];
