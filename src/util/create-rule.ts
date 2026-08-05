import { ESLintUtils } from "@typescript-eslint/utils";

/** Extra `meta.docs` fields this plugin's rules carry. */
export interface SafeFunctionsDocs {
  /** Every rule here needs `parserOptions.projectService` (or `project`). */
  requiresTypeChecking?: boolean;
  /** Which shipped preset enables the rule. */
  recommended?: "strict" | "recommended";
}

// Each rule has a README section; `### result/no-throw` renders as the anchor
// `#resultno-throw`.
export const createRule = ESLintUtils.RuleCreator<SafeFunctionsDocs>(
  (name) => `https://github.com/campfhir/safe-functions#result${name}`,
);
