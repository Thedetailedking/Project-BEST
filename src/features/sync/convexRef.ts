import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as syncModule from "../../../convex/sync.js";

export type SyncApi = FilterApi<
  ApiFromModules<{ sync: typeof syncModule }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy so typecheck works before `npx convex dev` generates `_generated/api`.
export const syncApi = anyApi as unknown as SyncApi;
