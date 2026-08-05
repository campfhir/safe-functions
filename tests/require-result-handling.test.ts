import rule from "../src/rules/require-result-handling.js";
import { makeRuleTester } from "./rule-tester.js";

const ruleTester = makeRuleTester();

const PRELUDE = `
  import { err, isOk, map, ok, type AsyncResult, type Result, type User } from './result';
  declare function loadUser(id: string): AsyncResult<User, "NOT_FOUND" | "DB_ERROR">;
  declare function parse(raw: string): Result<number, "NAN">;
`;

ruleTester.run("require-result-handling", rule, {
  valid: [
    {
      name: "early-return guard narrows before .val",
      code: `${PRELUDE}
        export async function main(id: string): AsyncResult<User, "NOT_FOUND" | "DB_ERROR"> {
          const r = await loadUser(id);
          if (!r.ok) return r;
          const user = r.val;
          return ok(user);
        }
      `,
    },
    {
      name: "positive if-branch narrows",
      code: `${PRELUDE}
        export function main(raw: string): number {
          const r = parse(raw);
          if (r.ok) {
            return r.val;
          }
          return 0;
        }
      `,
    },
    {
      name: "ternary narrows",
      code: `${PRELUDE}
        export function main(raw: string): number {
          const r = parse(raw);
          return r.ok ? r.val : 0;
        }
      `,
    },
    {
      name: "switch on the discriminant narrows",
      code: `${PRELUDE}
        export function main(raw: string): number {
          const r = parse(raw);
          switch (r.ok) {
            case true:
              return r.val;
            case false:
              return r.err.type === "NAN" ? -1 : 0;
          }
        }
      `,
    },
    {
      name: "a user-defined type guard narrows",
      code: `${PRELUDE}
        export function main(raw: string): number {
          const r = parse(raw);
          return isOk(r) ? r.val : 0;
        }
      `,
    },
    {
      name: "reading .err inside the failure branch",
      code: `${PRELUDE}
        export function main(raw: string): string {
          const r = parse(raw);
          if (!r.ok) {
            switch (r.err.type) {
              case "NAN":
                return "nan";
            }
          }
          return "ok";
        }
      `,
    },
    {
      name: "propagating a Result by returning it",
      code: `${PRELUDE}
        export function main(raw: string): Result<number, "NAN"> {
          return parse(raw);
        }
      `,
    },
    {
      name: "passing a Result to a combinator",
      code: `${PRELUDE}
        export function main(raw: string): Result<string, "NAN"> {
          return map(parse(raw), (n) => String(n));
        }
      `,
    },
    {
      name: "explicit discard with the void operator",
      code: `${PRELUDE}
        export function main(raw: string): void {
          void parse(raw);
        }
      `,
    },
    {
      name: "explicit discard of a floating AsyncResult",
      code: `${PRELUDE}
        export function main(id: string): void {
          void loadUser(id);
        }
      `,
    },
    {
      name: "assigning a Result defers handling to the reader",
      code: `${PRELUDE}
        let held: Result<number, "NAN">;
        export function main(raw: string): void {
          held = parse(raw);
        }
      `,
    },
  ],
  invalid: [
    {
      name: ".val read straight off an awaited call",
      code: `${PRELUDE}
        export async function main(id: string) {
          const user = (await loadUser(id)).val;
          return user;
        }
      `,
      errors: [{ messageId: "unhandledAccess", data: { property: "val" } }],
    },
    {
      name: ".val read without any guard",
      code: `${PRELUDE}
        export function main(raw: string) {
          const r = parse(raw);
          return r.val;
        }
      `,
      errors: [{ messageId: "unhandledAccess", data: { property: "val" } }],
    },
    {
      name: "non-null assertion does not count as a check",
      code: `${PRELUDE}
        export function main(raw: string) {
          const r = parse(raw);
          return r.val!;
        }
      `,
      errors: [{ messageId: "unhandledAccess", data: { property: "val" } }],
    },
    {
      name: "optional chaining does not count as a check",
      code: `${PRELUDE}
        export function main(raw: string) {
          const r = parse(raw);
          return r?.val;
        }
      `,
      errors: [{ messageId: "unhandledAccess", data: { property: "val" } }],
    },
    {
      name: ".err read on the wrong branch",
      code: `${PRELUDE}
        export function main(raw: string) {
          const r = parse(raw);
          return r.err;
        }
      `,
      errors: [{ messageId: "unhandledAccess", data: { property: "err" } }],
    },
    {
      name: "reading .val after only checking the wrong way round",
      code: `${PRELUDE}
        export function main(raw: string): number {
          const r = parse(raw);
          if (!r.ok) {
            // no return — control flow falls through with the Err branch alive
          }
          return r.val;
        }
      `,
      errors: [{ messageId: "unhandledAccess", data: { property: "val" } }],
    },
    {
      name: "Result dropped in statement position",
      code: `${PRELUDE}
        export function main(raw: string): void {
          parse(raw);
        }
      `,
      errors: [{ messageId: "unusedResult" }],
    },
    {
      name: "combinator chain dropped in statement position",
      code: `${PRELUDE}
        export function main(raw: string): void {
          map(parse(raw), (n) => String(n));
        }
      `,
      errors: [{ messageId: "unusedResult" }],
    },
    {
      name: "AsyncResult never awaited",
      code: `${PRELUDE}
        export function main(id: string): void {
          loadUser(id);
        }
      `,
      errors: [{ messageId: "floatingAsyncResult" }],
    },
    {
      name: "awaited AsyncResult dropped in statement position",
      code: `${PRELUDE}
        export async function main(id: string) {
          await loadUser(id);
        }
      `,
      errors: [{ messageId: "unusedResult" }],
    },
  ],
});
