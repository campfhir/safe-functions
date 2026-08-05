/**
 * The core `Result` vocabulary enforced by this plugin.
 *
 * Bring your own module if you prefer — the rules recognise these types
 * structurally (an `ok` discriminant paired with `val` / `err`), not by import
 * path, so any equivalent definition works.
 */

/** A string-tagged error payload. `type` is what `switch` statements match on. */
export type Err<S extends string = string> = {
  /** The error tag. A string literal union is what makes matching exhaustive. */
  type: S;
  /** Optional human-readable detail. Never load-bearing for control flow. */
  message?: string;
  /** The original thrown value, when this `Err` came from `wrap` / `wrapAsync`. */
  cause?: unknown;
};

/* eslint-disable @typescript-eslint/no-redundant-type-constituents --
   `S extends string | unknown` collapses to `unknown`, but the constraint is
   written out deliberately: it documents that `S` is *meant* to be a string
   union and is what `require-tagged-errors` nudges callers toward supplying. */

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

/* eslint-enable @typescript-eslint/no-redundant-type-constituents */

/** Async variant. */
export type AsyncResult<T, S extends string = string> = Promise<Result<T, S>>;

/** Extract the success type from a `Result`. */
export type ResultValue<R> = R extends { ok: true; val: infer T } ? T : never;

/** Extract the error tag union from a `Result`. */
export type ResultTag<R> = R extends { ok: false; err: Err<infer S> } ? S : never;
