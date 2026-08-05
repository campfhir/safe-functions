import rule from "../src/rules/no-unwrapped-async.js";
import { makeRuleTester } from "./rule-tester.js";

const ruleTester = makeRuleTester();

ruleTester.run("no-unwrapped-async", rule, {
  valid: [
    {
      name: "async function annotated AsyncResult",
      code: `
        import { ok, type AsyncResult, type User } from './result';
        export async function loadUser(id: string): AsyncResult<User, "NOT_FOUND" | "DB_ERROR"> {
          return ok({ id, name: "x" });
        }
      `,
    },
    {
      name: "async function annotated Promise<Result<...>>",
      code: `
        import { ok, type Result, type User } from './result';
        export async function loadUser(id: string): Promise<Result<User, "NOT_FOUND">> {
          return ok({ id, name: "x" });
        }
      `,
    },
    {
      name: "awaiting an AsyncResult",
      code: `
        import { ok, type AsyncResult } from './result';
        declare function load(): AsyncResult<number, "E">;
        export async function main(): AsyncResult<number, "E"> {
          const r = await load();
          return r;
        }
      `,
    },
    {
      name: "third-party promise wrapped with wrapAsync",
      code: `
        import { wrapAsync, type AsyncResult } from './result';
        declare function thirdParty(): Promise<string>;
        export async function main(): AsyncResult<string, "NETWORK_ERROR"> {
          return await wrapAsync(() => thirdParty(), "NETWORK_ERROR");
        }
      `,
    },
    {
      name: "an await inside a wrapAsync callback is exempt",
      code: `
        import { wrapAsync, type AsyncResult } from './result';
        declare function thirdParty(): Promise<string>;
        export async function main(): AsyncResult<string, "NETWORK_ERROR"> {
          return await wrapAsync(async () => await thirdParty(), "NETWORK_ERROR");
        }
      `,
    },
    {
      name: "sync function with no annotation is untouched",
      code: `export function add(a: number, b: number) { return a + b; }`,
    },
    {
      name: "awaiting a non-promise value is not a leak",
      code: `
        import { type AsyncResult, ok } from './result';
        export async function main(): AsyncResult<number, "E"> {
          const n = await 1;
          return ok(n);
        }
      `,
    },
  ],
  invalid: [
    {
      name: "async function returning a naked Promise",
      code: `
        import { type User } from './result';
        export async function loadUser(id: string): Promise<User> {
          return { id, name: "x" };
        }
      `,
      errors: [{ messageId: "nakedPromise" }],
    },
    {
      name: "async function returning Promise<void>",
      code: `export async function flush(): Promise<void> {}`,
      errors: [{ messageId: "nakedPromise" }],
    },
    {
      name: "async function with no return type annotation",
      code: `
        export async function loadUser(id: string) {
          return { id };
        }
      `,
      errors: [{ messageId: "missingReturnType" }],
    },
    {
      name: "sync function declaring a naked Promise",
      code: `
        declare function thirdParty(): Promise<string>;
        export function passthrough(): Promise<string> {
          return thirdParty();
        }
      `,
      errors: [{ messageId: "nakedPromise" }],
    },
    {
      name: "awaiting a third-party promise directly",
      code: `
        import { ok, type AsyncResult } from './result';
        declare function thirdParty(): Promise<string>;
        export async function main(): AsyncResult<string, "E"> {
          const s = await thirdParty();
          return ok(s);
        }
      `,
      errors: [{ messageId: "unwrappedAwait" }],
    },
    {
      name: "async arrow with a naked Promise annotation",
      code: `
        export const load = async (): Promise<number> => 1;
      `,
      errors: [{ messageId: "nakedPromise" }],
    },
  ],
});
