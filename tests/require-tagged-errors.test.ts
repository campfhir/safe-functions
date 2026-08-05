import rule from "../src/rules/require-tagged-errors.js";
import { makeRuleTester } from "./rule-tester.js";

const ruleTester = makeRuleTester();

ruleTester.run("require-tagged-errors", rule, {
  valid: [
    {
      name: "a string-literal union tag",
      code: `
        import { err, ok, type Result } from './result';
        export function f(n: number): Result<number, "OUT_OF_RANGE" | "NAN"> {
          return n > 0 ? ok(n) : err("OUT_OF_RANGE");
        }
      `,
    },
    {
      name: "a single literal tag",
      code: `
        import { ok, type Result } from './result';
        export function f(): Result<number, "NAN"> {
          return ok(1);
        }
      `,
    },
    {
      name: "AsyncResult with a literal union",
      code: `
        import { ok, type AsyncResult } from './result';
        export async function f(): AsyncResult<number, "TIMEOUT" | "NOT_FOUND"> {
          return ok(1);
        }
      `,
    },
    {
      name: "ErrResult with a literal tag",
      code: `
        import { err, type ErrResult } from './result';
        export function fail(): ErrResult<"NOPE"> {
          return err("NOPE");
        }
      `,
    },
    {
      name: "a generic parameter constrained to string passes the tag through",
      code: `
        import { err, type Result } from './result';
        export function fail<S extends string>(tag: S): Result<never, S> {
          return err(tag);
        }
      `,
    },
    {
      name: "an inferred Result from err() keeps its literal tag",
      code: `
        import { err, ok } from './result';
        export function f(n: number) {
          return n > 0 ? ok(n) : err("OUT_OF_RANGE");
        }
      `,
    },
    {
      name: "an alias carrying a literal union is fine structurally",
      code: `
        import { ok, type Result } from './result';
        type LoadResult = Result<number, "A" | "B">;
        export function f(): LoadResult {
          return ok(1);
        }
      `,
    },
    {
      name: "a function returning only Ok has no tag to check",
      code: `
        import { ok } from './result';
        export function f() {
          return ok(1);
        }
      `,
    },
    {
      name: "Result in a parameter position is checked too",
      code: `
        import { type Result } from './result';
        export declare function consume(r: Result<number, "NAN">): void;
      `,
    },
  ],
  invalid: [
    {
      name: "Result with no tag argument",
      code: `
        import { ok, type Result } from './result';
        export function f(): Result<number> {
          return ok(1);
        }
      `,
      errors: [{ messageId: "missingErrorTag", data: { name: "Result" } }],
    },
    {
      name: "Result with no type arguments at all",
      code: `
        import { type Result } from './result';
        export declare function consume(r: Result): void;
      `,
      errors: [{ messageId: "missingErrorTag", data: { name: "Result" } }],
    },
    {
      name: "tag widened to string",
      code: `
        import { ok, type Result } from './result';
        export function f(): Result<number, string> {
          return ok(1);
        }
      `,
      errors: [{ messageId: "widenedErrorTag", data: { type: "string" } }],
    },
    {
      name: "AsyncResult defaulting S to string",
      code: `
        import { ok, type AsyncResult } from './result';
        export async function f(): AsyncResult<number> {
          return ok(1);
        }
      `,
      errors: [{ messageId: "missingErrorTag", data: { name: "AsyncResult" } }],
    },
    {
      name: "ErrResult with no tag",
      code: `
        import { type ErrResult } from './result';
        export declare function fail(): ErrResult;
      `,
      errors: [{ messageId: "missingErrorTag", data: { name: "ErrResult" } }],
    },
    {
      name: "an alias hiding a widened tag is caught structurally",
      code: `
        import { ok } from './result';
        import type { Result } from './result';
        type Widened = { ok: true; val: number; err?: never } | { ok: false; val?: never; err: { type: string } };
        export function f(): Widened {
          return ok(1);
        }
      `,
      errors: [{ messageId: "widenedErrorTag", data: { type: "string" } }],
    },
  ],
});
