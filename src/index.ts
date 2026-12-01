import type { TSESLint } from "@typescript-eslint/utils";

import noThrow from "./rules/no-throw.js";
import noUnwrappedAsync from "./rules/no-unwrapped-async.js";
import requireResultHandling from "./rules/require-result-handling.js";
import requireTaggedErrors from "./rules/require-tagged-errors.js";

const rules = {
  "no-throw": noThrow,
  "no-unwrapped-async": noUnwrappedAsync,
  "require-result-handling": requireResultHandling,
  "require-tagged-errors": requireTaggedErrors,
} satisfies Record<string, TSESLint.RuleModule<string, readonly unknown[]>>;

const meta = {
  name: "@campfhir/safe-functions",
  version: "0.2.0",
} as const;

/** The plugin object, for `plugins: { result }` in a flat config. */
const plugin = { meta, rules };

/**
 * All four rules as errors.
 *
 * This preset sets `plugins` and `rules` only. You still supply a `files` scope,
 * `languageOptions.parser` (this package ships none — without it ESLint falls
 * back to espree and no TypeScript parses), and
 * `languageOptions.parserOptions.projectService`, since the rules cannot run
 * without type information.
 */
const strict: TSESLint.FlatConfig.Config = {
  name: "safe-functions/strict",
  plugins: { result: plugin },
  rules: {
    "result/no-throw": "error",
    "result/no-unwrapped-async": "error",
    "result/require-result-handling": "error",
    "result/require-tagged-errors": "error",
  },
};

/**
 * The two rules that catch outright unsound code, as errors; the two that are
 * mostly about signature hygiene, as warnings. A gentler migration on-ramp.
 */
const recommended: TSESLint.FlatConfig.Config = {
  name: "safe-functions/recommended",
  plugins: { result: plugin },
  rules: {
    "result/no-throw": "error",
    "result/require-result-handling": "error",
    "result/no-unwrapped-async": "warn",
    "result/require-tagged-errors": "warn",
  },
};

const configs = { strict, recommended };

export { configs, meta, rules };
export default { ...plugin, configs };
