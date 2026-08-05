import * as path from "node:path";

import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import { minimatch } from "minimatch";

import { createRule, type SafeFunctionsRule } from "../util/create-rule.js";
import {
  enclosingFunction,
  isCaughtLocally,
  isInsideWrapCallback,
  isWrapCall,
  returnsNeverAnnotation,
} from "../util/scope.js";
import { createThrowCache, throwSiteOfCall } from "../util/throws.js";

export type Options = [
  {
    /** Files/globs where throwing is permitted (e.g. assertion utilities). */
    allow?: string[];
    /** Permit `throw` inside functions annotated `never`. */
    allowNeverReturns?: boolean;
  },
];

export type MessageIds = "noThrow" | "transitiveThrow";

function matchesAllow(
  filename: string,
  patterns: readonly string[],
  cwd: string,
): boolean {
  if (patterns.length === 0) return false;
  const relative = path.relative(cwd, filename).split(path.sep).join("/");
  return patterns.some(
    (pattern) =>
      minimatch(relative, pattern, { dot: true }) ||
      minimatch(filename, pattern, { dot: true }),
  );
}

const rule: SafeFunctionsRule<Options, MessageIds> = createRule({
  name: "no-throw",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow `throw`; return an `ErrResult` so failures are values, not control flow",
      requiresTypeChecking: true,
    },
    messages: {
      noThrow:
        "Unexpected `throw`. Return `err(\"TAG\")` as an `ErrResult` instead so the failure is visible in the type.",
      transitiveThrow:
        "`{{callee}}` can throw ({{origin}}). Wrap the call with `wrap`/`wrapAsync`, or make `{{callee}}` return a `Result`.",
    },
    schema: [
      {
        type: "object",
        additionalProperties: false,
        properties: {
          allow: {
            type: "array",
            items: { type: "string" },
            description: "Files/globs where throwing is permitted.",
          },
          allowNeverReturns: {
            type: "boolean",
            description: "Permit `throw` inside functions annotated `never`.",
          },
        },
      },
    ],
  },
  defaultOptions: [{ allow: [], allowNeverReturns: false }],
  create(context, [options]) {
    const allow = options.allow ?? [];
    const allowNeverReturns = options.allowNeverReturns ?? false;

    // The whole file is exempt — skip building the program-backed machinery.
    if (matchesAllow(context.filename, allow, context.cwd)) return {};

    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();
    const cache = createThrowCache();

    /** True when the enclosing function is itself permitted to throw. */
    function inNeverReturningFunction(node: TSESTree.Node): boolean {
      if (!allowNeverReturns) return false;
      const fn = enclosingFunction(node);
      return fn !== undefined && returnsNeverAnnotation(fn);
    }

    function checkCall(
      node: TSESTree.CallExpression | TSESTree.NewExpression,
    ): void {
      if (node.type === AST_NODE_TYPES.CallExpression && isWrapCall(node)) return;
      if (isInsideWrapCallback(node)) return;
      // A `try`/`catch` around the call already turns the throw into control
      // flow the author has acknowledged.
      if (isCaughtLocally(node)) return;
      if (inNeverReturningFunction(node)) return;

      const tsNode = services.esTreeNodeToTSNodeMap.get(node);
      const site = throwSiteOfCall(tsNode, checker, cache);
      if (!site) return;

      const callee = context.sourceCode.getText(node.callee);
      const origin =
        site.via.length === 0
          ? "it throws directly"
          : `via ${[...site.via].join(" → ")}`;

      context.report({
        node,
        messageId: "transitiveThrow",
        data: { callee, origin },
      });
    }

    return {
      ThrowStatement(node): void {
        if (isInsideWrapCallback(node)) return;
        if (isCaughtLocally(node)) return;
        if (inNeverReturningFunction(node)) return;
        context.report({ node, messageId: "noThrow" });
      },
      CallExpression: checkCall,
      NewExpression: checkCall,
    };
  },
});

export default rule;
