import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as automationsModule from "../../../convex/automations.js";
import type * as automationsMutationsModule from "../../../convex/automationsMutations.js";

export type AutomationsApi = FilterApi<
  ApiFromModules<{
    automations: typeof automationsModule;
    automationsMutations: typeof automationsMutationsModule;
  }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy so Next.js routes and UI typecheck without codegen.
export const automationsApi = anyApi as unknown as AutomationsApi;
