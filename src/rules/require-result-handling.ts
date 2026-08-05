import { AST_NODE_TYPES, ESLintUtils } from "@typescript-eslint/utils";
import type * as ts from "typescript";

import { createRule, type SafeFunctionsRule } from "../util/create-rule.js";
import {
  isErrShape,
  isOkShape,
  isPromiseLike,
  isResultType,
} from "../util/result-type.js";

export type Options = [];
export type MessageIds = "unhandledAccess" | "unusedResult" | "floatingAsyncResult";

/**
 * Handling is detected through TypeScript's own control-flow narrowing: if the
 * type at the access site still carries both branches of the union, then no
 * `ok` check guards this path. That gets `if`, `!`, ternary, `switch`, early
 * return, and user-defined type guards (`isOk`) for free.
 */
const rule: SafeFunctionsRule<Options, MessageIds> = createRule({
  name: "require-result-handling",
  meta: {
    type: "problem",
    docs: {
      description:
        "Require the `ok` discriminant to be checked before `val`/`err` is used, and forbid silently dropped Results",
      requiresTypeChecking: true,
    },
    messages: {
      unhandledAccess:
        "`.{{property}}` is used without checking `ok` first. Narrow with `if (!r.ok) return r;` before reading `.{{property}}`.",
      unusedResult:
        "This `Result` is dropped without being handled. Propagate it, pattern match on `ok`, or discard it explicitly with `void`.",
      floatingAsyncResult:
        "This `AsyncResult` is never awaited, so its failure is silently dropped. `await` it, or discard it explicitly with `void`.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    function constituents(type: ts.Type): ts.Type[] {
      return type.isUnion() ? type.types : [type];
    }

    return {
      MemberExpression(node): void {
        if (node.computed || node.property.type !== AST_NODE_TYPES.Identifier) {
          return;
        }
        const property = node.property.name;
        if (property !== "val" && property !== "err") return;

        const type = services.getTypeAtLocation(node.object);
        if (!isResultType(type, checker)) return;

        // Reading `.val` is unsafe while an Err branch survives; reading `.err`
        // is unsafe while an Ok branch survives.
        const stillReachable = constituents(type).some((part) =>
          property === "val" ? isErrShape(part, checker) : isOkShape(part, checker),
        );
        if (!stillReachable) return;

        context.report({
          node: node.property,
          messageId: "unhandledAccess",
          data: { property },
        });
      },

      ExpressionStatement(node): void {
        const expression = node.expression;

        // `void r` is the sanctioned explicit discard.
        if (
          expression.type === AST_NODE_TYPES.UnaryExpression &&
          expression.operator === "void"
        ) {
          return;
        }
        // An assignment stores the Result; whoever reads it is on the hook.
        if (expression.type === AST_NODE_TYPES.AssignmentExpression) return;

        const type = services.getTypeAtLocation(expression);

        // Order matters: an unawaited AsyncResult is a distinct (and more
        // urgent) mistake than a dropped Result, so check promises first.
        if (isPromiseLike(type, checker)) {
          const awaited = checker.getAwaitedType(type);
          if (awaited && isResultType(awaited, checker)) {
            context.report({ node: expression, messageId: "floatingAsyncResult" });
          }
          return;
        }

        if (isResultType(type, checker)) {
          context.report({ node: expression, messageId: "unusedResult" });
        }
      },
    };
  },
});

export default rule;
