// A standalone copy of the Result vocabulary, so tests exercise the rules'
// *structural* recognition rather than an import-path special case.

export type Err<S extends string = string> = {
  type: S;
  message?: string;
  cause?: unknown;
};

export type OkResult<T = unknown> = T extends void
  ? { ok: true; val?: never; err?: never }
  : { ok: true; val: T; err?: never };

export type ErrResult<S extends string | unknown = unknown> = S extends string
  ? { ok: false; val?: never; err: Err<S> }
  : { ok: false; val?: never; err: Err<string> };

export type Result<T = unknown, S extends string | unknown = unknown> =
  | OkResult<T>
  | ErrResult<S>;

export type AsyncResult<T, S extends string = string> = Promise<Result<T, S>>;

export declare function ok<T>(val: T): OkResult<T>;
export declare function err<const S extends string>(type: S): ErrResult<S>;

export declare function isOk<T, S extends string>(
  result: Result<T, S>,
): result is Extract<Result<T, S>, { ok: true }>;

export function wrap<T, const S extends string>(
  fn: () => T,
  tag: S,
): Result<T, S> {
  try {
    return ok(fn()) as Result<T, S>;
  } catch {
    return err(tag) as Result<T, S>;
  }
}

export async function wrapAsync<T, const S extends string>(
  fn: () => T | Promise<T>,
  tag: S,
): AsyncResult<Awaited<T>, S> {
  try {
    return ok((await fn()) as Awaited<T>) as Result<Awaited<T>, S>;
  } catch {
    return err(tag) as Result<Awaited<T>, S>;
  }
}

export declare function map<T, U, S extends string>(
  result: Result<T, S>,
  fn: (val: T) => U,
): Result<U, S>;

export interface User {
  id: string;
  name: string;
}
