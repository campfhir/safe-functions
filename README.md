# safe-functions

> Enforce `Result`-based error handling in TypeScript projects. No unhandled throws, no naked promises — every fallible function returns a `Result` you can pattern match on.

An ESLint plugin (with type-aware rules powered by `typescript-eslint`) that walks your project's AST **and** type information to guarantee that async functions and throwing functions are surfaced as `Result<T, S>` / `AsyncResult<T, S>` at their boundaries.

## Why

Exceptions in TypeScript are invisible in the type system. A function signature tells you nothing about whether it throws, and `Promise<T>` tells you nothing about rejection shapes. This plugin flips that: errors become values with a discriminated shape, so the compiler — and your reviewers — can see every failure path.

```ts
const result = await fetchPatient(id);

if (!result.ok) {
  // Pattern match on the error tag — exhaustively, if you like
  switch (result.err.type) {
    case "NOT_FOUND":
      return render404();
    case "TIMEOUT":
      return retry();
    default:
      return renderError(result.err);
  }
}

// result.val is narrowed to T here
render(result.val);
```

## The Result types

The plugin enforces usage of the following core types. Import them from `@campfhir/safe-functions/types`, or bring your own module — recognition is **structural** (an `ok` discriminant paired with `val` / `err`), not based on import path, so any equivalent definition works.

```ts
/** A string-tagged error payload. `type` is what `switch` statements match on. */
export type Err<S extends string = string> = {
  type: S;
  message?: string;
  cause?: unknown;
};

/** Success — `val` is present unless T is void. */
export type OkResult<T = unknown> = T extends void
  ? { ok: true; val?: never; err?: never }
  : { ok: true; val: T; err?: never };

/** Failure — `err` carries a string-tagged Err for pattern matching. */
export type ErrResult<S extends string | unknown = unknown> = S extends string
  ? { ok: false; val?: never; err: Err<S> }
  : { ok: false; val?: never; err: Err<string> };

/** The discriminated union. */
export type Result<T = unknown, S extends string | unknown = unknown> =
  | OkResult<T>
  | ErrResult<S>;

/** Async variant. */
export type AsyncResult<T, S extends string = string> = Promise<Result<T, S>>;
```

The `S` type parameter is the string literal union of error tags (`"NOT_FOUND" | "TIMEOUT"`), which is what makes `switch (result.err.type)` exhaustive.

## Installation

```bash
npm install --save-dev @campfhir/safe-functions typescript-eslint
```

The rules are **type-aware**, so your ESLint config must run with type information enabled.

## Configuration (flat config)

```js
// eslint.config.js
import tseslint from "typescript-eslint";
import result from "@campfhir/safe-functions";

export default tseslint.config(
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { result },
    rules: {
      "result/no-unwrapped-async": "error",
      "result/no-throw": "error",
      "result/require-result-handling": "error",
      "result/require-tagged-errors": "error",
    },
  },
);
```

`languageOptions.parser` is required. This plugin ships no parser of its own, so without it ESLint falls back to `espree` and every TypeScript file fails to parse (`Parsing error: Unexpected token {`).

Or use a shipped preset. Presets set `plugins` and `rules` only — you supply the `files` scope, the parser, and the `parserOptions`, since the rules cannot run without a program:

```js
export default tseslint.config({
  files: ["src/**/*.ts"],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
  },
  extends: [result.configs.strict],
});
```

If you already extend a type-checked base config, that sets the parser for you — scope both to the same `files` block and drop the explicit `parser`:

```js
export default tseslint.config({
  files: ["src/**/*.ts"],
  extends: [...tseslint.configs.recommendedTypeChecked, result.configs.strict],
  languageOptions: {
    parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
  },
});
```

| Preset | `no-throw` | `require-result-handling` | `no-unwrapped-async` | `require-tagged-errors` |
| --- | --- | --- | --- | --- |
| `strict` | error | error | error | error |
| `recommended` | error | error | warn | warn |

`recommended` is a migration on-ramp: the two rules that catch outright unsound code stay errors, while the two that are mostly signature hygiene warn.

### Frameworks that dictate your signatures

`no-unwrapped-async` requires async functions to return `AsyncResult`. Where a framework owns the signature, that is impossible to satisfy — a Next.js Server Component must return `Promise<JSX.Element>`, a route handler must return `Promise<Response>`. Enabled over `app/**`, the rule reports every one of them and can never be satisfied:

```
src/app/page.tsx   `Page` is async but has no return type annotation …   result/no-unwrapped-async
src/app/route.ts   `GET` returns a naked `Promise<Response>` …            result/no-unwrapped-async
```

Scope the strict set to code whose signatures you own, and run only the framework-agnostic rules over the rest:

```js
const typeAware = { parser: tseslint.parser, parserOptions: { project: true } };

export default [
  // …your base config…

  // Full strictness where you own the signatures.
  {
    files: ["src/lib/**/*.ts", "src/server/**/*.ts"],
    languageOptions: typeAware,
    plugins: { result },
    rules: {
      "result/no-throw": "error",
      "result/no-unwrapped-async": "error",
      "result/require-result-handling": "error",
      "result/require-tagged-errors": "error",
    },
  },

  // UI code: only the rules that don't fight async components.
  {
    files: ["src/app/**/*.ts", "src/app/**/*.tsx", "src/components/**/*.tsx"],
    languageOptions: typeAware,
    plugins: { result },
    rules: {
      "result/no-throw": "error",
      "result/require-result-handling": "error",
    },
  },
];
```

`no-throw` still does useful work in UI code: it reports the *call* into a throwing library function, pointing at where the fix belongs. Once that function returns a `Result`, an async component consuming it is clean under both ESLint and `tsc`:

```tsx
export default async function Page() {
  const r = await getUser("1");
  if (!r.ok) return <div>failed: {r.err.type}</div>;
  return <div>{r.val.name}</div>;
}
```

**Pick one registration style.** Do not combine `{ ...result.configs.strict }` with `plugins: { result }` on overlapping globs — the preset registers the inner plugin object while `result` is the default export, and ESLint rejects the mismatch:

```
ConfigError: Key "plugins": Cannot redefine plugin "result".
```

Multi-block setups like the one above should use `plugins: { result }` throughout, listing rules explicitly.

## Rules

### `result/no-unwrapped-async`

Async functions must declare an `AsyncResult<T, S>` (or `Promise<Result<T, S>>`) return type. A bare `Promise<T>` from your own code is a lint error — rejection is an untyped escape hatch.

```ts
// ❌ Error: async function returns a naked Promise
async function loadUser(id: string): Promise<User> { ... }

// ✅
async function loadUser(id: string): AsyncResult<User, "NOT_FOUND" | "DB_ERROR"> { ... }
```

Third-party calls that return plain promises must be wrapped at the call site (see `wrap` helpers below) — awaiting them directly outside a wrapper is flagged.

### `result/no-throw`

`throw` statements are disallowed in application code. The rule uses the type checker to also catch *transitive* throws: calling a function whose implementation throws (and isn't wrapped) is reported at the call site.

```ts
// ❌
function parseConfig(raw: string): Config {
  if (!raw) throw new Error("empty config");
  ...
}

// ✅
function parseConfig(raw: string): Result<Config, "EMPTY_CONFIG" | "INVALID_JSON"> {
  if (!raw) return err("EMPTY_CONFIG");
  ...
}
```

**Options**

```jsonc
{
  "result/no-throw": ["error", {
    // Files/globs where throwing is permitted (e.g. assertion utilities)
    "allow": ["src/invariant.ts"],
    // Permit `throw` inside functions annotated `never` (fatal/unreachable helpers)
    "allowNeverReturns": true
  }]
}
```

### `result/require-result-handling`

Every expression whose type is `Result` / `AsyncResult` must be handled before its value is used: the `ok` discriminant must be checked (via `if`, ternary, `switch`, or an approved combinator) on every path that touches `.val`.

```ts
// ❌ Error: `.val` accessed without checking `.ok`
const user = (await loadUser(id)).val;

// ✅
const r = await loadUser(id);
if (!r.ok) return r; // propagate upward — still a Result
const user = r.val;
```

Handling is detected through TypeScript's own control-flow narrowing, so `if`, `!`, ternaries, `switch`, early returns, and user-defined type guards (`isOk`) all count — if the type at the access site still carries both branches of the union, nothing guarded it.

Results may also be propagated (`return r`), transformed with recognized combinators (`map`, `mapErr`, `andThen`), or explicitly discarded with the `void` operator. Silent drops are errors:

```ts
parse(raw);        // ❌ unusedResult — the Result is dropped
loadUser(id);      // ❌ floatingAsyncResult — never awaited, failure vanishes
void parse(raw);   // ✅ discard is explicit and reviewable
```

### `result/require-tagged-errors`

`ErrResult` payloads must use a **string-literal union** for `S`, not plain `string`, so downstream `switch` statements over `err.type` can be exhaustive.

```ts
// ❌ untaggable — S widened to string
function f(): Result<number> { ... }

// ✅
function f(): Result<number, "OUT_OF_RANGE" | "NAN"> { ... }
```

## Interop helpers

Wrapping third-party code that throws or rejects:

```ts
import { wrap, wrapAsync } from "@campfhir/safe-functions/helpers";

// sync, throwing API → Result
const parsed = wrap(() => JSON.parse(raw), "INVALID_JSON");

// promise-returning API → AsyncResult
const res = await wrapAsync(() => fetch(url), "NETWORK_ERROR");
```

Calls inside `wrap`/`wrapAsync` callbacks are exempt from `no-throw` and `no-unwrapped-async`. The thrown value is preserved on `err.cause`, and its message on `err.message`, so nothing is lost in translation.

The same module ships the constructors, guards, and combinators the rules recognise:

| Helper | Signature |
| --- | --- |
| `ok` | `ok()` / `ok(val)` → `OkResult` |
| `err` | `err(tag, { message?, cause? })` → `ErrResult` |
| `isOk` / `isErr` | narrowing type guards |
| `map` / `mapErr` | transform one branch, pass the other through |
| `andThen` | chain a second `Result`-returning step |
| `all` | `Result[]` → `Result<T[]>`, failing fast |

## How it works

The rules combine two passes:

1. **AST pass** — `ThrowStatement`, `AwaitExpression`, member access on `.val`/`.err`, and return-type annotations are collected per function scope via the ESLint visitor.
2. **Type pass** — using `parserServices.program`, the checker resolves whether a call expression's return type is (or contains) `Result`, whether a callee's declaration body throws, and whether `S` resolves to a literal union. This is what lets the plugin catch transitive throws and unannotated promises that inference would otherwise hide.

Because of the type pass, the plugin requires `projectService: true` (or `project`) in your parser options and will not run on files outside your `tsconfig`.

## Limitations

Worth knowing before you turn `no-throw` on across a large codebase:

- **`.d.ts` declarations carry no body.** Transitive throw analysis can only see functions whose implementation is part of your program. `JSON.parse` and every third-party API are invisible to it — that is precisely what `wrap` is for.
- **Call chains are followed 4 frames deep.** Deeper throws are missed rather than guessed at. Mutually recursive functions terminate safely.
- **A `try`/`catch` at the call site silences the report.** Once the author has written a `catch`, the throw is control flow they have acknowledged; `no-throw` steps out of the way.
- **`require-tagged-errors` allows generic pass-through.** `function fail<S extends string>(tag: S): Result<never, S>` is fine — the tag is still a literal at each call site.

## Development

```bash
pnpm install
pnpm test        # rule tests (@typescript-eslint/rule-tester) + helper unit tests
pnpm typecheck
pnpm lint
pnpm build       # dual ESM/CJS via tsup
```

Rule tests run against `tests/fixtures/`, which holds a standalone copy of the `Result` vocabulary — so the suite exercises structural recognition rather than an import-path special case.

## Performance notes

Type-aware linting is slower than syntactic linting. Recommendations:

- Scope the rules to `src/**` and exclude tests if they intentionally throw.
- Use `projectService` (typescript-eslint v8+) for incremental program reuse.
- In CI, run with `--cache`.

## License

MIT
