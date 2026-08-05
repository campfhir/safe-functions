import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { RuleTester } from "@typescript-eslint/rule-tester";
import { afterAll, describe, it } from "vitest";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));

/** Repository root — where package.json and jsr.json live. */
export const ROOT = path.join(TESTS_DIR, "..");

export const FIXTURES = path.join(TESTS_DIR, "fixtures");

export function makeRuleTester(): RuleTester {
  return new RuleTester({
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.json",
        tsconfigRootDir: FIXTURES,
      },
    },
  });
}
