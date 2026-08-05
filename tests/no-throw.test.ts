import rule from "../src/rules/no-throw.js";
import { makeRuleTester } from "./rule-tester.js";

const ruleTester = makeRuleTester();

ruleTester.run("no-throw", rule, {
  valid: [
    {
      name: "returning an ErrResult instead of throwing",
      code: `
        import { err, ok, type Result } from './result';
        export function parseConfig(raw: string): Result<string, "EMPTY_CONFIG"> {
          if (!raw) return err("EMPTY_CONFIG");
          return ok(raw);
        }
      `,
    },
    {
      name: "calling a function that does not throw",
      code: `
        import { neverThrows } from './throwing';
        export function bump(n: number): number {
          return neverThrows(n);
        }
      `,
    },
    {
      name: "a throwing callee whose own throw is caught internally",
      code: `
        import { catchesItsOwnThrow } from './throwing';
        export function read(raw: string): string {
          return catchesItsOwnThrow(raw);
        }
      `,
    },
    {
      name: "throw inside a wrap callback",
      code: `
        import { wrap } from './result';
        export const parsed = wrap(() => { throw new Error("boom"); }, "BAD");
      `,
    },
    {
      name: "calling a throwing function inside a wrap callback",
      code: `
        import { wrap } from './result';
        import { throwsDirectly } from './throwing';
        export const parsed = wrap(() => throwsDirectly(""), "BAD");
      `,
    },
    {
      name: "calling a throwing function inside try/catch at the call site",
      code: `
        import { throwsDirectly } from './throwing';
        export function read(raw: string): string {
          try {
            return throwsDirectly(raw);
          } catch {
            return "";
          }
        }
      `,
    },
    {
      name: "a throw belonging to a nested, uncalled function",
      code: `
        import { throwsInsideNestedCallback } from './throwing';
        export function keep(items: string[]): string[] {
          return throwsInsideNestedCallback(items);
        }
      `,
    },
    {
      name: "allow glob exempts the whole file",
      options: [{ allow: ["**/fixtures/file.ts"] }],
      code: `export function invariant(cond: boolean): void { if (!cond) throw new Error("bad"); }`,
    },
    {
      name: "allowNeverReturns permits throws in never-annotated helpers",
      options: [{ allowNeverReturns: true }],
      code: `export function fatal(message: string): never { throw new Error(message); }`,
    },
    {
      name: "allowNeverReturns also silences the call site",
      options: [{ allowNeverReturns: true }],
      code: `
        import { throwsDirectly } from './throwing';
        export function fatal(raw: string): never {
          throwsDirectly(raw);
          throw new Error(raw);
        }
      `,
    },
  ],
  invalid: [
    {
      name: "a bare throw",
      code: `
        export function parseConfig(raw: string): string {
          if (!raw) throw new Error("empty config");
          return raw;
        }
      `,
      errors: [{ messageId: "noThrow" }],
    },
    {
      name: "throw in a rethrowing catch clause still escapes",
      code: `
        export function read(raw: string): string {
          try {
            return raw;
          } catch (e) {
            throw e;
          }
        }
      `,
      errors: [{ messageId: "noThrow" }],
    },
    {
      name: "calling a directly throwing function",
      code: `
        import { throwsDirectly } from './throwing';
        export function read(raw: string): string {
          return throwsDirectly(raw);
        }
      `,
      errors: [
        {
          messageId: "transitiveThrow",
          data: { callee: "throwsDirectly", origin: "it throws directly" },
        },
      ],
    },
    {
      name: "calling a transitively throwing function",
      code: `
        import { throwsIndirectly } from './throwing';
        export function read(raw: string): string {
          return throwsIndirectly(raw);
        }
      `,
      errors: [
        {
          messageId: "transitiveThrow",
          data: {
            callee: "throwsIndirectly",
            origin: "via throwsDirectly",
          },
        },
      ],
    },
    {
      name: "allowNeverReturns off (the default) still reports never-annotated helpers",
      code: `export function fatal(message: string): never { throw new Error(message); }`,
      errors: [{ messageId: "noThrow" }],
    },
    {
      name: "allow glob that does not match leaves the throw reported",
      options: [{ allow: ["src/invariant.ts"] }],
      code: `export function invariant(cond: boolean): void { if (!cond) throw new Error("bad"); }`,
      errors: [{ messageId: "noThrow" }],
    },
  ],
});
