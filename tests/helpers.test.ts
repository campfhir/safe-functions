import { describe, expect, it } from "vitest";

import {
  all,
  andThen,
  err,
  isErr,
  isOk,
  map,
  mapErr,
  ok,
  wrap,
  wrapAsync,
} from "../src/helpers/index.js";

describe("ok / err", () => {
  it("omits val entirely for the void overload", () => {
    expect(ok()).toEqual({ ok: true });
    expect("val" in ok()).toBe(false);
  });

  it("carries val, and keeps undefined distinguishable from absent", () => {
    expect(ok(1)).toEqual({ ok: true, val: 1 });
    expect(ok(undefined)).toEqual({ ok: true, val: undefined });
    expect("val" in ok(undefined)).toBe(true);
  });

  it("builds a tagged error, omitting empty detail fields", () => {
    expect(err("NOT_FOUND")).toEqual({ ok: false, err: { type: "NOT_FOUND" } });
    expect(err("TIMEOUT", { message: "slow" })).toEqual({
      ok: false,
      err: { type: "TIMEOUT", message: "slow" },
    });
  });
});

describe("guards", () => {
  it("narrows both ways", () => {
    const good = ok(2) as ReturnType<typeof ok<number>>;
    expect(isOk(good)).toBe(true);
    expect(isErr(good)).toBe(false);

    const bad = err("NAN");
    expect(isOk(bad)).toBe(false);
    expect(isErr(bad)).toBe(true);
  });
});

describe("wrap", () => {
  it("returns Ok for a callback that succeeds", () => {
    expect(
      wrap((): unknown => JSON.parse('{"a":1}'), "INVALID_JSON"),
    ).toEqual({ ok: true, val: { a: 1 } });
  });

  it("converts a throw into the given tag, preserving the cause", () => {
    const cause = new Error("boom");
    const result = wrap(() => {
      throw cause;
    }, "INVALID_JSON");

    expect(result.ok).toBe(false);
    expect(result.err).toMatchObject({ type: "INVALID_JSON", message: "boom" });
    expect(result.err?.cause).toBe(cause);
  });

  it("captures a thrown non-Error", () => {
    const result = wrap(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the point is that non-Errors are captured too
      throw "plain string";
    }, "BAD");
    expect(result.err).toMatchObject({ type: "BAD", message: "plain string" });
  });
});

describe("wrapAsync", () => {
  it("returns Ok for a resolving promise", async () => {
    await expect(wrapAsync(() => Promise.resolve(7), "NETWORK_ERROR")).resolves.toEqual(
      { ok: true, val: 7 },
    );
  });

  it("converts a rejection into the given tag", async () => {
    const result = await wrapAsync(
      () => Promise.reject(new Error("offline")),
      "NETWORK_ERROR",
    );
    expect(result.ok).toBe(false);
    expect(result.err).toMatchObject({ type: "NETWORK_ERROR", message: "offline" });
  });

  it("also catches a synchronous throw from the callback", async () => {
    const result = await wrapAsync(() => {
      throw new Error("sync");
    }, "NETWORK_ERROR");
    expect(result.err).toMatchObject({ type: "NETWORK_ERROR", message: "sync" });
  });
});

describe("combinators", () => {
  it("map transforms Ok and passes Err through untouched", () => {
    expect(map(ok(2), (n) => n * 3)).toEqual({ ok: true, val: 6 });
    const failure = err("NAN");
    expect(map(failure, (n: never) => n)).toBe(failure);
  });

  it("mapErr retags Err and passes Ok through untouched", () => {
    const success = ok(2);
    expect(mapErr(success, () => ({ type: "OTHER" as const }))).toBe(success);
    expect(mapErr(err("NAN"), (e) => ({ type: "WRAPPED" as const, cause: e }))).toMatchObject(
      { ok: false, err: { type: "WRAPPED" } },
    );
  });

  it("andThen chains on success and short-circuits on failure", () => {
    expect(andThen(ok(2), (n) => ok(n + 1))).toEqual({ ok: true, val: 3 });
    expect(andThen(ok(2), () => err("NOPE"))).toEqual({
      ok: false,
      err: { type: "NOPE" },
    });
    const failure = err("FIRST");
    expect(andThen(failure, () => ok(1))).toBe(failure);
  });

  it("all collects successes and fails fast on the first Err", () => {
    expect(all([ok(1), ok(2), ok(3)])).toEqual({ ok: true, val: [1, 2, 3] });

    const failure = err("SECOND");
    expect(all([ok(1), failure, ok(3)])).toBe(failure);
  });
});
