/**
 * Structural recognition of `Result` types via the TypeScript checker.
 *
 * Recognition is deliberately structural rather than import-based: any type
 * shaped like `{ ok: true, val } | { ok: false, err }` counts, so consumers can
 * bring their own `Result` module. Alias names are used only as a fast path.
 */

import * as ts from "typescript";

// `AsyncResult` is deliberately absent: a promise *of* a Result is not itself a
// Result, and conflating them would let floating promises pass as handled.
const RESULT_ALIAS_NAMES = new Set(["Result", "OkResult", "ErrResult"]);

/** Split a union into its constituents; non-unions yield a single-element list. */
function parts(type: ts.Type): ts.Type[] {
  return type.isUnion() ? type.types : [type];
}

function propType(
  type: ts.Type,
  name: string,
  checker: ts.TypeChecker,
): ts.Type | undefined {
  const symbol = type.getProperty(name);
  if (!symbol) return undefined;
  const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0];
  return declaration
    ? checker.getTypeOfSymbolAtLocation(symbol, declaration)
    : undefined;
}

/** True when every constituent of `okType` is the boolean literal `wanted`. */
function isBooleanLiteral(
  okType: ts.Type | undefined,
  wanted: boolean,
  checker: ts.TypeChecker,
): boolean {
  if (!okType) return false;
  const constituents = parts(okType);
  if (constituents.length === 0) return false;
  return constituents.every(
    (part) => checker.typeToString(part) === String(wanted),
  );
}

/** `{ ok: true; val: T }` — the success branch. */
export function isOkShape(type: ts.Type, checker: ts.TypeChecker): boolean {
  if (!isBooleanLiteral(propType(type, "ok", checker), true, checker)) {
    return false;
  }
  // `val` is absent when T is void, so its presence cannot be required. What
  // distinguishes an Ok from any `{ ok: true }` object is that `err` is absent.
  const err = propType(type, "err", checker);
  return err === undefined || isAbsent(err);
}

/** `{ ok: false; err: Err<S> }` — the failure branch. */
export function isErrShape(type: ts.Type, checker: ts.TypeChecker): boolean {
  if (!isBooleanLiteral(propType(type, "ok", checker), false, checker)) {
    return false;
  }
  return propType(type, "err", checker) !== undefined;
}

/**
 * True when a property is effectively "not there": declared `never`, or an
 * optional `?: never` (which the checker reports as `undefined`).
 */
function isAbsent(type: ts.Type): boolean {
  const absent = ts.TypeFlags.Never | ts.TypeFlags.Undefined;
  return parts(type).every((part) => (part.flags & absent) !== 0);
}

/**
 * True when `type` is a `Result` — a union carrying both an Ok and an Err
 * branch, or a bare branch of one (a function returning only `err(...)` still
 * participates in Result handling).
 */
export function isResultType(type: ts.Type, checker: ts.TypeChecker): boolean {
  if (type.aliasSymbol && RESULT_ALIAS_NAMES.has(type.aliasSymbol.getName())) {
    return true;
  }
  const constituents = parts(type).filter(
    (part) => !isNullishOrNever(part),
  );
  if (constituents.length === 0) return false;
  const hasOk = constituents.some((part) => isOkShape(part, checker));
  const hasErr = constituents.some((part) => isErrShape(part, checker));
  if (hasOk && hasErr) return true;
  // A single branch counts, but only when it is unambiguously Result-shaped:
  // every constituent must be one branch or the other.
  return (
    (hasOk || hasErr) &&
    constituents.every(
      (part) => isOkShape(part, checker) || isErrShape(part, checker),
    )
  );
}

function isNullishOrNever(type: ts.Type): boolean {
  const nullishOrNever =
    ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Never;
  return (type.flags & nullishOrNever) !== 0;
}

/** True when `type` is a `Result`, or a promise resolving to one. */
export function isResultOrAsyncResult(
  type: ts.Type,
  checker: ts.TypeChecker,
): boolean {
  if (isResultType(type, checker)) return true;
  const awaited = checker.getAwaitedType(type);
  return awaited !== undefined && awaited !== type
    ? isResultType(awaited, checker)
    : false;
}

/** True when any constituent is a thenable. */
export function isPromiseLike(
  type: ts.Type,
  checker: ts.TypeChecker,
): boolean {
  return parts(type).some((part) => {
    const then = part.getProperty("then");
    if (!then) return false;
    const declaration = then.valueDeclaration ?? then.declarations?.[0];
    if (!declaration) return false;
    const thenType = checker.getTypeOfSymbolAtLocation(then, declaration);
    return thenType.getCallSignatures().length > 0;
  });
}

/**
 * The set of error tags reachable from a `Result` type, or `undefined` when the
 * type carries no Err branch at all.
 *
 * Returns `{ widened: true }` when `S` resolved to plain `string` — the case
 * `require-tagged-errors` exists to catch.
 */
export function errorTagsOf(
  type: ts.Type,
  checker: ts.TypeChecker,
): { widened: boolean; tags: string[] } | undefined {
  const awaited = checker.getAwaitedType(type) ?? type;
  const errBranches = parts(awaited).filter((part) => isErrShape(part, checker));
  if (errBranches.length === 0) return undefined;

  const tags: string[] = [];
  let widened = false;

  for (const branch of errBranches) {
    const errType = propType(branch, "err", checker);
    if (!errType) continue;
    for (const errPart of parts(errType)) {
      const tagType = propType(errPart, "type", checker);
      if (!tagType) {
        widened = true;
        continue;
      }
      for (const tagPart of parts(tagType)) {
        if (tagPart.isStringLiteral()) {
          tags.push(tagPart.value);
        } else {
          // `string`, `any`, or anything else non-literal is untaggable.
          widened = true;
        }
      }
    }
  }

  return { widened, tags };
}
