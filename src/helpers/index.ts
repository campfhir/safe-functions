/**
 * Runtime helpers for producing and interoperating with `Result` values.
 *
 * `wrap` / `wrapAsync` are the sanctioned boundary between third-party code
 * that throws or rejects and your own `Result`-returning code. The `no-throw`
 * and `no-unwrapped-async` rules treat their callbacks as exempt.
 */

import type { AsyncResult, Err, ErrResult, OkResult, Result } from "../types/index.js";

/** Build a success `Result`. */
export function ok(): OkResult<void>;
export function ok<T>(val: T): OkResult<T>;
export function ok<T>(val?: T): OkResult<T> | OkResult<void> {
  return (arguments.length === 0 ? { ok: true } : { ok: true, val }) as OkResult<T>;
}

/** Build a failure `Result` from a string tag. */
export function err<const S extends string>(
  type: S,
  detail?: { message?: string; cause?: unknown },
): ErrResult<S> {
  const payload: Err<S> = { type };
  if (detail?.message !== undefined) payload.message = detail.message;
  if (detail?.cause !== undefined) payload.cause = detail.cause;
  return { ok: false, err: payload } as ErrResult<S>;
}

/** Type guard narrowing a `Result` to its success branch. */
export function isOk<T, S extends string>(
  result: Result<T, S>,
): result is Extract<Result<T, S>, { ok: true }> {
  return result.ok;
}

/** Type guard narrowing a `Result` to its failure branch. */
export function isErr<T, S extends string>(
  result: Result<T, S>,
): result is Extract<Result<T, S>, { ok: false }> {
  return !result.ok;
}

/**
 * Run a throwing, synchronous callback and capture any throw as `Err<S>`.
 *
 * ```ts
 * const parsed = wrap(() => JSON.parse(raw), "INVALID_JSON");
 * ```
 */
export function wrap<T, const S extends string>(
  fn: () => T,
  tag: S,
): Result<T, S> {
  try {
    return ok(fn()) as Result<T, S>;
  } catch (cause) {
    return err(tag, { message: messageOf(cause), cause });
  }
}

/**
 * Run a promise-returning callback and capture rejection as `Err<S>`.
 *
 * ```ts
 * const res = await wrapAsync(() => fetch(url), "NETWORK_ERROR");
 * ```
 */
export async function wrapAsync<T, const S extends string>(
  fn: () => T | Promise<T>,
  tag: S,
): AsyncResult<Awaited<T>, S> {
  try {
    return ok((await fn()) as Awaited<T>) as Result<Awaited<T>, S>;
  } catch (cause) {
    return err(tag, { message: messageOf(cause), cause });
  }
}

/** Apply `fn` to the success value, leaving failures untouched. */
export function map<T, U, S extends string>(
  result: Result<T, S>,
  fn: (val: T) => U,
): Result<U, S> {
  return result.ok ? (ok(fn(result.val as T)) as Result<U, S>) : (result as Result<U, S>);
}

/** Apply `fn` to the error tag, leaving successes untouched. */
export function mapErr<T, S extends string, S2 extends string>(
  result: Result<T, S>,
  fn: (e: Err<S>) => Err<S2>,
): Result<T, S2> {
  if (result.ok) return result as Result<T, S2>;
  return { ok: false, err: fn(result.err as Err<S>) } as Result<T, S2>;
}

/** Chain a second `Result`-returning step onto a success. */
export function andThen<T, U, S extends string, S2 extends string>(
  result: Result<T, S>,
  fn: (val: T) => Result<U, S2>,
): Result<U, S | S2> {
  return result.ok
    ? (fn(result.val as T) as Result<U, S | S2>)
    : (result as Result<U, S | S2>);
}

/** Collect an array of `Result`s into a `Result` of an array, failing fast. */
export function all<T, S extends string>(
  results: readonly Result<T, S>[],
): Result<T[], S> {
  const vals: T[] = [];
  for (const result of results) {
    if (!result.ok) return result as Result<T[], S>;
    vals.push(result.val as T);
  }
  return ok(vals) as Result<T[], S>;
}

function messageOf(cause: unknown): string | undefined {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "string") return cause;
  return undefined;
}
