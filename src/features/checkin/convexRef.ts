import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as checkinModule from "../../../convex/checkin.js";
import type * as checkinActionsModule from "../../../convex/checkinActions.js";

export type CheckInApi = FilterApi<
  ApiFromModules<{
    checkin: typeof checkinModule;
    checkinActions: typeof checkinActionsModule;
  }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy so Next.js routes and UI typecheck without codegen.
export const checkinApi = anyApi as unknown as CheckInApi;
