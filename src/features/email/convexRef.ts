import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as emailModule from "../../../convex/email.js";
import type * as emailMutationsModule from "../../../convex/emailMutations.js";

export type EmailApi = FilterApi<
  ApiFromModules<{
    email: typeof emailModule;
    emailMutations: typeof emailMutationsModule;
  }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy so Next.js routes and UI typecheck without codegen.
export const emailApi = anyApi as unknown as EmailApi;
