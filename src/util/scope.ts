/**
 * AST-pass helpers: locating enclosing function scopes and recognising the
 * `wrap` / `wrapAsync` interop boundary.
 */

import { AST_NODE_TYPES, type TSESTree } from "@typescript-eslint/utils";

/** Callees whose callback argument is exempt from `no-throw` / `no-unwrapped-async`. */
export const WRAP_HELPERS = new Set(["wrap", "wrapAsync"]);

export type FunctionNode =
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression
  | TSESTree.ArrowFunctionExpression;

const FUNCTION_TYPES = new Set<AST_NODE_TYPES>([
  AST_NODE_TYPES.FunctionDeclaration,
  AST_NODE_TYPES.FunctionExpression,
  AST_NODE_TYPES.ArrowFunctionExpression,
]);

export function isFunctionNode(node: TSESTree.Node): node is FunctionNode {
  return FUNCTION_TYPES.has(node.type);
}

/** The nearest enclosing function, or `undefined` at module top level. */
export function enclosingFunction(
  node: TSESTree.Node,
): FunctionNode | undefined {
  for (let current = node.parent; current; current = current.parent) {
    if (isFunctionNode(current)) return current;
  }
  return undefined;
}

/**
 * True when `node` sits in the `try` block of a `try`/`catch`, without crossing
 * a function boundary — the author has already turned the throw into control
 * flow they handle.
 */
export function isCaughtLocally(node: TSESTree.Node): boolean {
  let child: TSESTree.Node = node;
  for (
    let current = node.parent;
    current;
    child = current, current = current.parent
  ) {
    if (
      current.type === AST_NODE_TYPES.TryStatement &&
      current.handler !== null &&
      current.block === child
    ) {
      return true;
    }
    if (isFunctionNode(current)) return false;
  }
  return false;
}

/** The simple name of a call's callee: `wrap(...)` or `helpers.wrap(...)`. */
export function calleeName(
  node: TSESTree.CallExpression | TSESTree.NewExpression,
): string | undefined {
  const { callee } = node;
  if (callee.type === AST_NODE_TYPES.Identifier) return callee.name;
  if (
    callee.type === AST_NODE_TYPES.MemberExpression &&
    !callee.computed &&
    callee.property.type === AST_NODE_TYPES.Identifier
  ) {
    return callee.property.name;
  }
  return undefined;
}

/** True when this function *is* the callback argument of `wrap` / `wrapAsync`. */
export function isWrapCallback(node: TSESTree.Node): boolean {
  if (!isFunctionNode(node)) return false;
  const parent = node.parent;
  return (
    parent?.type === AST_NODE_TYPES.CallExpression &&
    (parent.arguments as TSESTree.Node[]).includes(node) &&
    WRAP_HELPERS.has(calleeName(parent) ?? "")
  );
}

/**
 * True when `node` sits inside a callback passed to `wrap` / `wrapAsync`.
 *
 * Only the callback body is exempt — code in the same statement but outside the
 * callback is still linted. Use `isWrapCallback` as well when the node under
 * inspection could be the callback itself.
 */
export function isInsideWrapCallback(node: TSESTree.Node): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (isWrapCallback(current)) return true;
  }
  return false;
}

/** True when the call is itself a `wrap` / `wrapAsync` invocation. */
export function isWrapCall(node: TSESTree.CallExpression): boolean {
  return WRAP_HELPERS.has(calleeName(node) ?? "");
}

/** The explicit return type annotation of a function, if any. */
export function returnTypeAnnotation(
  node: FunctionNode,
): TSESTree.TypeNode | undefined {
  return node.returnType?.typeAnnotation;
}

/** True when a function is annotated `: never`. */
export function returnsNeverAnnotation(node: FunctionNode): boolean {
  return returnTypeAnnotation(node)?.type === AST_NODE_TYPES.TSNeverKeyword;
}

/** A short, human-readable name for a function, for use in messages. */
export function describeFunction(node: FunctionNode): string {
  if (node.type === AST_NODE_TYPES.FunctionDeclaration && node.id) {
    return node.id.name;
  }
  const parent = node.parent;
  if (
    parent?.type === AST_NODE_TYPES.VariableDeclarator &&
    parent.id.type === AST_NODE_TYPES.Identifier
  ) {
    return parent.id.name;
  }
  if (
    (parent?.type === AST_NODE_TYPES.MethodDefinition ||
      parent?.type === AST_NODE_TYPES.Property) &&
    parent.key.type === AST_NODE_TYPES.Identifier
  ) {
    return parent.key.name;
  }
  return node.type === AST_NODE_TYPES.ArrowFunctionExpression
    ? "arrow function"
    : "function";
}
