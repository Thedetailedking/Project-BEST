import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as authModule from "../../../convex/auth.js";
import type * as usersModule from "../../../convex/users.js";

export type AuthUsersApi = FilterApi<
  ApiFromModules<{ auth: typeof authModule; users: typeof usersModule }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy so Next.js routes and UI typecheck without codegen.
export const authUsersApi = anyApi as unknown as AuthUsersApi;
