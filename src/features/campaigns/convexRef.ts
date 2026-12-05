import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as campaignsModule from "../../../convex/campaigns.js";
import type * as campaignsMutationsModule from "../../../convex/campaignsMutations.js";

export type CampaignsApi = FilterApi<
  ApiFromModules<{
    campaigns: typeof campaignsModule;
    campaignsMutations: typeof campaignsMutationsModule;
  }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy so Next.js routes and UI typecheck without codegen.
export const campaignsApi = anyApi as unknown as CampaignsApi;
