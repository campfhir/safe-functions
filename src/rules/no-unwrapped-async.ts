import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import type * as ts from "typescript";

import { createRule, type SafeFunctionsRule } from "../util/create-rule.js";
import { isPromiseLike, isResultType } from "../util/result-type.js";
import {
  describeFunction,
  type FunctionNode,
  isInsideWrapCallback,
  isWrapCall,
  isWrapCallback,
} from "../util/scope.js";

export type Options = [];
export type MessageIds = "missingReturnType" | "nakedPromise" | "unwrappedAwait";

const rule: SafeFunctionsRule<Options, MessageIds> = createRule({
  name: "no-unwrapped-async",
  meta: {
    type: "problem",
    docs: {
      description:
        "Require async functions to declare `AsyncResult<T, S>` and third-party promises to be wrapped",
      requiresTypeChecking: true,
    },
    messages: {
      missingReturnType:
        "`{{name}}` is async but has no return type annotation. Declare `AsyncResult<T, S>` so rejections are visible in the type.",
      nakedPromise:
        "`{{name}}` returns a naked `{{type}}`. Rejection is an untyped escape hatch — return `AsyncResult<T, S>` instead.",
      unwrappedAwait:
        "Awaiting a plain promise. Wrap it with `wrapAsync(() => …, \"TAG\")` so rejection becomes an `ErrResult`.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    /** The declared return type of a function, or `undefined` if unresolvable. */
    function declaredReturnType(node: FunctionNode): ts.Type | undefined {
      const annotation = node.returnType?.typeAnnotation;
      if (!annotation) return undefined;
      return checker.getTypeFromTypeNode(
        services.esTreeNodeToTSNodeMap.get(annotation) as ts.TypeNode,
      );
    }

    function resolvesToResult(type: ts.Type): boolean {
      if (isResultType(type, checker)) return true;
      const awaited = checker.getAwaitedType(type);
      return awaited !== undefined && isResultType(awaited, checker);
    }

    function checkFunction(node: FunctionNode): void {
      // The callback handed to `wrap`/`wrapAsync` is the interop boundary — it
      // is *supposed* to return a naked promise.
      if (isWrapCallback(node) || isInsideWrapCallback(node)) return;

      const annotation = node.returnType?.typeAnnotation;

      if (!annotation) {
        // Only async functions are *required* to annotate; a sync function with
        // an inferred non-promise return type is none of this rule's business.
        if (!node.async) return;
        context.report({
          node: node.returnType ?? nameTarget(node),
          messageId: "missingReturnType",
          data: { name: describeFunction(node) },
        });
        return;
      }

      const declared = declaredReturnType(node);
      if (!declared) return;

      // `void`/`never` annotations are not promises and not this rule's concern
      // for sync functions; for async functions TypeScript itself rejects them.
      if (!node.async && !isPromiseLike(declared, checker)) return;
      if (resolvesToResult(declared)) return;
      if (node.async && !isPromiseLike(declared, checker)) {
        // e.g. `async function f(): any`. Nothing useful to say.
        return;
      }

      context.report({
        node: annotation,
        messageId: "nakedPromise",
        data: {
          name: describeFunction(node),
          type: checker.typeToString(declared),
        },
      });
    }

    function nameTarget(node: FunctionNode): TSESTree.Node {
      return node.type === AST_NODE_TYPES.FunctionDeclaration && node.id
        ? node.id
        : node;
    }

    return {
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction,

      AwaitExpression(node): void {
        if (isInsideWrapCallback(node)) return;

        const argument = unwrapParens(node.argument);
        if (
          argument.type === AST_NODE_TYPES.CallExpression &&
          isWrapCall(argument)
        ) {
          return;
        }

        const type = services.getTypeAtLocation(node.argument);
        // Awaiting a non-promise is a no-op, not a leak.
        if (!isPromiseLike(type, checker)) return;
        if (resolvesToResult(type)) return;

        context.report({ node, messageId: "unwrappedAwait" });
      },
    };
  },
});

export default rule;

function unwrapParens(node: TSESTree.Expression): TSESTree.Expression {
  let current = node;
  while (current.type === AST_NODE_TYPES.TSNonNullExpression) {
    current = current.expression;
  }
  return current;
}
