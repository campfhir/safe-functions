import { ESLintUtils, type TSESLint } from "@typescript-eslint/utils";

/** Extra `meta.docs` fields this plugin's rules carry. */
export interface SafeFunctionsDocs {
  /** Every rule here needs `parserOptions.projectService` (or `project`). */
  requiresTypeChecking?: boolean;
  /** Which shipped preset enables the rule. */
  recommended?: "strict" | "recommended";
}

/**
 * What `createRule` hands back. Mirrors typescript-eslint's internal
 * `RuleModuleWithName`, which is not exported.
 */
export type SafeFunctionsRule<
  Options extends readonly unknown[],
  MessageIds extends string,
> = TSESLint.RuleModule<MessageIds, Options, SafeFunctionsDocs> & {
  name: string;
};

/**
 * The signature is spelled out rather than inferred so the public API carries an
 * explicit type: JSR will not generate `.d.ts` for inferred ("slow") types.
 */
export type SafeFunctionsRuleCreator = <
  Options extends readonly unknown[],
  MessageIds extends string,
>(
  rule: Readonly<
    ESLintUtils.RuleWithMetaAndName<Options, MessageIds, SafeFunctionsDocs>
  >,
) => SafeFunctionsRule<Options, MessageIds>;

// Each rule has a README section; `### result/no-throw` renders as the anchor
// `#resultno-throw`.
export const createRule: SafeFunctionsRuleCreator =
  ESLintUtils.RuleCreator<SafeFunctionsDocs>(
    (name) => `https://github.com/campfhir/safe-functions#result${name}`,
  );
