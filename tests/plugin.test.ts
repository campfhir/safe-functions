import { readFileSync } from "node:fs";
import * as path from "node:path";

import { ESLint, type Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import plugin, { configs, meta, rules } from "../src/index.js";
import { FIXTURES, ROOT } from "./rule-tester.js";

function readJson(name: string): { name?: string; version?: string } {
  return JSON.parse(readFileSync(path.join(ROOT, name), "utf8")) as {
    name?: string;
    version?: string;
  };
}

const RULE_NAMES = [
  "no-throw",
  "no-unwrapped-async",
  "require-result-handling",
  "require-tagged-errors",
] as const;

describe("release metadata", () => {
  // The version is declared in three places that no tool keeps in sync:
  // package.json (npm), jsr.json (JSR), and plugin meta (what ESLint reports).
  it("declares the same name and version for npm, JSR, and ESLint", () => {
    const pkg = readJson("package.json");
    const jsr = readJson("jsr.json");

    // Anchor on the values actually read from disk so a failed read cannot make
    // this pass vacuously (`undefined === undefined`).
    expect(pkg.name).toBe("@campfhir/safe-functions");
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);

    expect(jsr.name).toBe(pkg.name);
    expect(meta.name).toBe(pkg.name);

    expect(jsr.version).toBe(pkg.version);
    expect(meta.version).toBe(pkg.version);
  });
});

describe("plugin shape", () => {
  it("exports exactly the documented rules", () => {
    expect(Object.keys(rules).sort()).toEqual([...RULE_NAMES].sort());
  });

  it("gives every rule a description, a schema, and a docs URL", () => {
    for (const [name, rule] of Object.entries(rules)) {
      expect(rule.meta.docs?.description, name).toBeTruthy();
      expect(rule.meta.docs?.url, name).toContain(name);
      expect(rule.meta.schema, name).toBeDefined();
    }
  });

  it("declares every rule as type-aware", () => {
    for (const [name, rule] of Object.entries(rules)) {
      expect(rule.meta.docs?.requiresTypeChecking, name).toBe(true);
    }
  });

  it("enables all four rules as errors in the strict preset", () => {
    expect(configs.strict.rules).toEqual({
      "result/no-throw": "error",
      "result/no-unwrapped-async": "error",
      "result/require-result-handling": "error",
      "result/require-tagged-errors": "error",
    });
  });

  it("references only rules that exist from every preset", () => {
    for (const [presetName, preset] of Object.entries(configs)) {
      for (const ruleId of Object.keys(preset.rules ?? {})) {
        const [namespace, ruleName] = ruleId.split("/");
        expect(namespace, presetName).toBe("result");
        expect(RULE_NAMES, presetName).toContain(ruleName);
      }
    }
  });

  it("exposes the presets on the default export", () => {
    expect(plugin.configs.strict).toBe(configs.strict);
    expect(plugin.rules).toBe(rules);
  });
});

describe("end to end through ESLint with the strict preset", () => {
  async function lint(code: string): Promise<ESLint.LintResult> {
    // typescript-eslint and @eslint/core each declare their own structurally
    // incompatible `LanguageOptions`; the cast is the usual way across.
    const config = {
      files: ["**/*.ts"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          project: "./tsconfig.json",
          tsconfigRootDir: FIXTURES,
          // With CI=true the parser builds one program and reuses it, so
          // every lintText call after the first would see stale types.
          disallowAutomaticSingleRunInference: true,
        },
      },
      ...configs.strict,
    } as unknown as Linter.Config;

    const eslint = new ESLint({
      cwd: FIXTURES,
      overrideConfigFile: true,
      overrideConfig: [config],
    });
    const [result] = await eslint.lintText(code, {
      filePath: path.join(FIXTURES, "file.ts"),
    });
    if (!result) throw new Error("ESLint returned no result");
    return result;
  }

  it("passes clean Result-based code", async () => {
    const result = await lint(`
      import { err, ok, type AsyncResult, type User } from './result';

      export async function loadUser(id: string): AsyncResult<User, "NOT_FOUND"> {
        if (!id) return err("NOT_FOUND");
        return ok({ id, name: "x" });
      }

      export async function render(id: string): AsyncResult<string, "NOT_FOUND"> {
        const r = await loadUser(id);
        if (!r.ok) return r;
        return ok(r.val.name);
      }
    `);
    expect(result.messages.map((m) => m.message)).toEqual([]);
  });

  it("reports each violation from the rule it belongs to", async () => {
    const result = await lint(`
      import { type User } from './result';
      import { throwsDirectly } from './throwing';

      export async function loadUser(id: string): Promise<User> {
        throwsDirectly(id);
        if (!id) throw new Error("no id");
        return { id, name: "x" };
      }
    `);
    const ruleIds = new Set(result.messages.map((m) => m.ruleId));
    expect(ruleIds).toContain("result/no-unwrapped-async");
    expect(ruleIds).toContain("result/no-throw");
  });

  it("flags a widened error tag and an unhandled .val together", async () => {
    const result = await lint(`
      import { ok, type Result } from './result';

      declare function parse(raw: string): Result<number, string>;

      export function main(raw: string): Result<number, "NAN"> {
        const r = parse(raw);
        return ok(r.val);
      }
    `);
    const ruleIds = new Set(result.messages.map((m) => m.ruleId));
    expect(ruleIds).toContain("result/require-tagged-errors");
    expect(ruleIds).toContain("result/require-result-handling");
  });
});
