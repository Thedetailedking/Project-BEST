import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as opsModule from "../../../convex/ops.js";

export type OpsApi = FilterApi<
  ApiFromModules<{ ops: typeof opsModule }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

export const opsApi = anyApi as unknown as OpsApi;
