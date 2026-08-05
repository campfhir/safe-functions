/**
 * Transitive throw analysis over the TypeScript AST.
 *
 * `no-throw` reports a bare `throw` from the AST pass; this module is the type
 * pass that lets it also report *calls* to functions that throw. Declarations
 * are resolved through the checker, so the callee may live in another file — as
 * long as its body is part of the program (`.d.ts` files carry no body, so
 * ambient and third-party APIs are invisible here by construction).
 */

import * as ts from "typescript";

/** How many call frames deep to follow before giving up. */
export const MAX_THROW_DEPTH = 4;

export interface ThrowSite {
  /** Name of the function whose body throws. */
  functionName: string;
  /** `[callee, callee's callee, ...]` — empty when the throw is direct. */
  via: string[];
}

/** Per-file memo shared across every node visit in one lint run. */
export type ThrowCache = Map<ts.Node, ThrowSite | null>;

export function createThrowCache(): ThrowCache {
  return new Map();
}

/**
 * True when `node` is inside a `try` block whose `try` statement has a `catch`,
 * without crossing a function boundary — i.e. the throw does not escape.
 */
function isCaughtLocally(node: ts.Node, functionBoundary: ts.Node): boolean {
  let child = node;
  for (let current = node.parent; current; child = current, current = current.parent) {
    if (current === functionBoundary) return false;
    if (
      ts.isTryStatement(current) &&
      current.catchClause !== undefined &&
      current.tryBlock === child
    ) {
      return true;
    }
    if (isFunctionLike(current)) return false;
  }
  return false;
}

function isFunctionLike(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessor(node) ||
    ts.isSetAccessor(node)
  );
}

function bodyOf(node: ts.Node): ts.Node | undefined {
  return isFunctionLike(node) ? (node as ts.FunctionLikeDeclaration).body : undefined;
}

function nameOf(node: ts.Node): string {
  const named = node as ts.FunctionLikeDeclaration;
  if (named.name && ts.isIdentifier(named.name)) return named.name.text;
  const parent = node.parent;
  if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  if (parent && ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  return "anonymous function";
}

/** `wrap` / `wrapAsync` convert throws to values, so calls inside them are safe. */
const WRAP_HELPERS = new Set(["wrap", "wrapAsync"]);

function isWrapCall(node: ts.CallExpression): boolean {
  const { expression } = node;
  if (ts.isIdentifier(expression)) return WRAP_HELPERS.has(expression.text);
  if (ts.isPropertyAccessExpression(expression)) {
    return WRAP_HELPERS.has(expression.name.text);
  }
  return false;
}

function isAnalyzable(decl: ts.Node): boolean {
  const file = decl.getSourceFile();
  return (
    !file.isDeclarationFile &&
    !file.fileName.includes("/node_modules/") &&
    bodyOf(decl) !== undefined
  );
}

function resolveCallee(
  node: ts.CallExpression | ts.NewExpression,
  checker: ts.TypeChecker,
): ts.Node | undefined {
  const declaration = checker.getResolvedSignature(node)?.declaration;
  return declaration && isFunctionLike(declaration) && isAnalyzable(declaration)
    ? declaration
    : undefined;
}

/**
 * Analyse a function declaration for throws that escape it, following calls up
 * to `MAX_THROW_DEPTH` frames. Returns the throw site, or `null` if the
 * function cannot throw as far as the checker can see.
 */
export function analyzeThrows(
  decl: ts.Node,
  checker: ts.TypeChecker,
  cache: ThrowCache,
  depth = MAX_THROW_DEPTH,
): ThrowSite | null {
  const cached = cache.get(decl);
  if (cached !== undefined) return cached;

  const body = bodyOf(decl);
  if (!body) return null;

  // Seed the cache before recursing so mutual recursion terminates.
  cache.set(decl, null);

  const self = nameOf(decl);
  let found: ThrowSite | null = null;

  const visit = (node: ts.Node): void => {
    if (found) return;
    // Nested functions own their throws; they are analysed if and when called.
    if (node !== body && isFunctionLike(node)) return;

    if (ts.isThrowStatement(node) && !isCaughtLocally(node, decl)) {
      found = { functionName: self, via: [] };
      return;
    }

    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      depth > 0 &&
      !(ts.isCallExpression(node) && isWrapCall(node)) &&
      !isCaughtLocally(node, decl)
    ) {
      const callee = resolveCallee(node, checker);
      if (callee && callee !== decl) {
        const nested = analyzeThrows(callee, checker, cache, depth - 1);
        if (nested) {
          found = {
            functionName: nested.functionName,
            via: [nameOf(callee), ...nested.via].slice(0, MAX_THROW_DEPTH),
          };
          return;
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(body, visit);

  cache.set(decl, found);
  return found;
}

/**
 * The throw site reachable through a call expression, or `null`.
 *
 * Note the returned `via` chain omits the immediate callee when the throw is
 * direct, so callers can render "`f` throws" vs "`f` → `g` throws".
 */
export function throwSiteOfCall(
  node: ts.CallExpression | ts.NewExpression,
  checker: ts.TypeChecker,
  cache: ThrowCache,
): ThrowSite | null {
  const callee = resolveCallee(node, checker);
  return callee ? analyzeThrows(callee, checker, cache) : null;
}
