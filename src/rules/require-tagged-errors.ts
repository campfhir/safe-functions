import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import type * as ts from "typescript";

import { createRule, type SafeFunctionsRule } from "../util/create-rule.js";
import { errorTagsOf, isResultType } from "../util/result-type.js";
import type { FunctionNode } from "../util/scope.js";

export type Options = [];
export type MessageIds = "missingErrorTag" | "widenedErrorTag";

/**
 * Which type argument position carries the error-tag union `S`, per type name.
 */
const TAG_POSITION = new Map<string, number>([
  ["Result", 1],
  ["AsyncResult", 1],
  ["ErrResult", 0],
]);

const rule: SafeFunctionsRule<Options, MessageIds> = createRule({
  name: "require-tagged-errors",
  meta: {
    type: "problem",
    docs: {
      description:
        "Require `ErrResult` payloads to use a string-literal union so `switch` over `err.type` can be exhaustive",
      requiresTypeChecking: true,
    },
    messages: {
      missingErrorTag:
        "`{{name}}` is missing its error-tag parameter, so `S` widens to `string`. Write `{{name}}<…, \"TAG_A\" | \"TAG_B\">`.",
      widenedErrorTag:
        "Error tag resolved to `{{type}}` rather than a string-literal union, so `switch (err.type)` cannot be exhaustive.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    /** Functions whose annotation we already checked syntactically. */
    const annotatedFunctions = new Set<FunctionNode>();
    const inferredFunctions: FunctionNode[] = [];

    function typeOfNode(node: TSESTree.TypeNode): ts.Type {
      return checker.getTypeFromTypeNode(
        services.esTreeNodeToTSNodeMap.get(node) as ts.TypeNode,
      );
    }

    /** A literal union — or a generic parameter passing one through — is fine. */
    function isTaggable(type: ts.Type): boolean {
      const parts = type.isUnion() ? type.types : [type];
      return parts.every(
        (part) => part.isStringLiteral() || part.isTypeParameter(),
      );
    }

    /** Walk up to the function whose return annotation contains `node`. */
    function owningFunctionReturnType(
      node: TSESTree.Node,
    ): FunctionNode | undefined {
      for (let current = node.parent; current; current = current.parent) {
        if (current.type === AST_NODE_TYPES.TSTypeAnnotation) {
          const owner = current.parent;
          if (
            owner &&
            (owner.type === AST_NODE_TYPES.FunctionDeclaration ||
              owner.type === AST_NODE_TYPES.FunctionExpression ||
              owner.type === AST_NODE_TYPES.ArrowFunctionExpression) &&
            owner.returnType === current
          ) {
            return owner;
          }
          return undefined;
        }
      }
      return undefined;
    }

    return {
      TSTypeReference(node): void {
        if (node.typeName.type !== AST_NODE_TYPES.Identifier) return;
        const name = node.typeName.name;
        const position = TAG_POSITION.get(name);
        if (position === undefined) return;

        const owner = owningFunctionReturnType(node);
        if (owner) annotatedFunctions.add(owner);

        const args = node.typeArguments?.params ?? [];
        const tagNode = args[position];

        if (!tagNode) {
          context.report({
            node,
            messageId: "missingErrorTag",
            data: { name },
          });
          return;
        }

        const tagType = typeOfNode(tagNode);
        if (isTaggable(tagType)) return;

        context.report({
          node: tagNode,
          messageId: "widenedErrorTag",
          data: { type: checker.typeToString(tagType) },
        });
      },

      "FunctionDeclaration, FunctionExpression, ArrowFunctionExpression"(
        node: FunctionNode,
      ): void {
        inferredFunctions.push(node);
      },

      "Program:exit"(): void {
        // Functions whose Result comes from inference (or from a user-defined
        // alias) get a structural check instead of the syntactic one.
        for (const node of inferredFunctions) {
          if (annotatedFunctions.has(node)) continue;

          const tsNode = services.esTreeNodeToTSNodeMap.get(node);
          const signature = checker.getSignatureFromDeclaration(
            tsNode as ts.SignatureDeclaration,
          );
          if (!signature) continue;

          const returnType = checker.getReturnTypeOfSignature(signature);
          const resolved = checker.getAwaitedType(returnType) ?? returnType;
          if (!isResultType(resolved, checker)) continue;

          const tags = errorTagsOf(returnType, checker);
          if (!tags?.widened) continue;

          context.report({
            node: node.returnType ?? nameTarget(node),
            messageId: "widenedErrorTag",
            data: { type: "string" },
          });
        }
      },
    };
  },
});

export default rule;

function nameTarget(node: FunctionNode): TSESTree.Node {
  return node.type === AST_NODE_TYPES.FunctionDeclaration && node.id
    ? node.id
    : node;
}
